// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * rules/auth.ts — whether a connecting client is one of ours.
 * Pure functions: no SpacetimeDB imports, no side effects. The policy comes in
 * as a parameter (from content/config.json via the reducer module) rather than
 * being read here, so a test can fix the issuer and the rule never carries a
 * deployment's hostname.
 *
 * SpacetimeDB verifies a token's signature against the issuer named in that
 * token's own `iss` claim, and computes `Identity` from `iss` and `sub`. It
 * does not restrict which issuer, and it does not look at `aud` at all — so a
 * correctly signed Google or GitHub token authenticates, and a token another
 * application issued for itself is equally acceptable. This is the only place
 * "only our players may connect" can be said.
 */

import {
  realizes,
  ArchTraceables,
  ConTraceables,
} from '../../../src/clew/traceables/clew';

/** The operator's decision, from `content/config.json`'s `auth` block. */
export type AuthPolicy = {
  readonly requireLogin: boolean;
  readonly allowedIssuers: readonly string[];
  readonly audience: string;
};

/**
 * What the host extracted from the caller's token, reduced to what this rule
 * needs. Mirrors the SDK's `AuthCtx`: `jwt` is null when there is no token at
 * all, and also whenever the sender is internal.
 */
export type ConnectionAuth = {
  readonly isInternal: boolean;
  /**
   * The database's own publisher, from `moduleOwner`. The operator's CLI
   * identity is server-issued or spacetimedb.com, so it can never appear in
   * `allowedIssuers` — and a REST call runs this hook before `_requireOwner`
   * ever sees the sender, which would lock the owner out of `seed_*` and
   * `grant_xp` the moment login is switched on.
   */
  readonly isOwner: boolean;
  readonly jwt: {
    readonly issuer: string;
    readonly audience: readonly string[];
  } | null;
};

export type AuthDecision =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly reason: string };

const ALLOWED: AuthDecision = { allowed: true };

/**
 * Whether this connection may proceed.
 *
 * Returns a decision rather than throwing so the same matrix can be tested
 * without a database, and so the caller owns the error type.
 */
export const decideConnection = realizes(
  ConTraceables.CON_054_A_CONNECTION_MUST_CARRY_A_TOKEN_FROM_AN_ALLOWED_ISSUER_FOR_THIS_AUDIENCE,
  realizes(
    ArchTraceables.ARCH_021_THE_ISSUER_ALLOWLIST_IS_OPERATOR_CONFIG_NOT_A_LITERAL,
    function decideConnection(
      policy: AuthPolicy,
      auth: ConnectionAuth,
    ): AuthDecision {
      // A scheduled reducer calls as the database itself and carries no JWT.
      // Checked before `requireLogin` so that turning login on can never stop
      // a timer: every repeating schedule in this module arrives this way.
      if (auth.isInternal) return ALLOWED;

      // The owner is exempt for the same reason: their identity is not a
      // Keycloak one and cannot be allowlisted. Checked before `requireLogin`
      // so that enforcing login never shuts the operator out of their own
      // test hooks.
      if (auth.isOwner) return ALLOWED;

      // Off is the shipped default, because nothing that runs without a login
      // server can satisfy the check. `pnpm ui:start` connects with no
      // credentials, and the integration suite acts through identities minted
      // by `POST /v1/identity`, whose issuer is the host itself. Both arrive
      // here, since a REST reducer call is a connection too.
      //
      // Turning it on is therefore the deployment's job, and it cannot be
      // turned on until the client can obtain a token from the login server.
      // docs/DEPLOY.md owns that sequence.
      if (!policy.requireLogin) return ALLOWED;

      const { jwt } = auth;
      if (!jwt) {
        return { allowed: false, reason: 'a token is required to connect' };
      }

      // Compared by exact string, because `Identity` is derived from the exact
      // `iss`. A trailing slash here would be a different player.
      if (!policy.allowedIssuers.includes(jwt.issuer)) {
        return {
          allowed: false,
          reason: `issuer is not allowed: ${jwt.issuer}`,
        };
      }

      // The host never checks `aud`, so without this a token minted for some
      // other application by the very same issuer would be accepted.
      if (!jwt.audience.includes(policy.audience)) {
        return {
          allowed: false,
          reason: `token was not issued for this application`,
        };
      }

      return ALLOWED;
    },
  ),
);
