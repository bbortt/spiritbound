// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * auth/authConfig.ts — whether this build has a login server, read from the
 * build-time environment.
 *
 * Pure: no DOM, no network, no `import.meta`. The environment arrives as a
 * parameter so the whole matrix is testable, and so the one place that reads
 * `import.meta.env` is the browser shell.
 *
 * The issuer is validated harder than it looks necessary, because the module's
 * gate compares `iss` by exact string: a trailing slash or a stray space here
 * is not a typo the server forgives, it is a different issuer and every player
 * is refused. The same mistakes are rejected in `content/validateConfig.ts`,
 * for the same reason, on the other side of the wire.
 */

import { realizes, SwTraceables } from '../../../src/clew/traceables/clew';

/** What the client needs in order to sign a player in. */
export type AuthConfig = {
  /** Exactly the string the module allowlists, and the token's `iss`. */
  readonly issuer: string;
  /** The OIDC client id, which is also the audience the module checks. */
  readonly clientId: string;
  /** Where the login server sends the player back. */
  readonly redirectUri: string;
};

export type AuthConfigResult =
  /** No login server in this build: connect with no token, as in development. */
  | { readonly kind: 'anonymous' }
  | { readonly kind: 'configured'; readonly config: AuthConfig }
  /** Configured, but in a way that could only ever be refused. */
  | { readonly kind: 'invalid'; readonly reason: string };

/** The subset of `import.meta.env` this reads. */
export type AuthEnv = {
  readonly VITE_AUTH_ISSUER?: string | undefined;
  readonly VITE_AUTH_CLIENT_ID?: string | undefined;
};

const DEFAULT_CLIENT_ID = 'spiritbound-client';

/**
 * A loopback issuer is allowed over plain http so the flow can be exercised
 * against a login server on the same machine. Anything else must be https:
 * the token is a bearer credential, and the login server's own redirect would
 * be refused over http in any case.
 */
function _isLoopback(url: URL): boolean {
  return url.hostname === 'localhost' || url.hostname === '127.0.0.1';
}

export const readAuthConfig = realizes(
  SwTraceables.SW_098_THE_CLIENT_SIGNS_IN_WITH_THE_LOGIN_SERVER_WHEN_ONE_IS_CONFIGURED,
  function readAuthConfig(env: AuthEnv, origin: string): AuthConfigResult {
    const rawIssuer = env.VITE_AUTH_ISSUER ?? '';

    // Unset or blank is the development default, and the only way to say "no
    // login server" — deliberately not a separate boolean, so there is no
    // state where login is on and there is nothing to log in to.
    if (rawIssuer.trim() === '') return { kind: 'anonymous' };

    if (rawIssuer !== rawIssuer.trim()) {
      return {
        kind: 'invalid',
        reason:
          'VITE_AUTH_ISSUER has leading or trailing whitespace, which would not match the issuer the server allows',
      };
    }

    if (rawIssuer.endsWith('/')) {
      return {
        kind: 'invalid',
        reason: `VITE_AUTH_ISSUER must not end with a slash: the token's \`iss\` will be "${rawIssuer.replace(/\/+$/, '')}" and the two are compared exactly`,
      };
    }

    let issuerUrl: URL;
    try {
      issuerUrl = new URL(rawIssuer);
    } catch {
      return {
        kind: 'invalid',
        reason: `VITE_AUTH_ISSUER is not a URL: ${rawIssuer}`,
      };
    }

    if (issuerUrl.protocol !== 'https:' && !_isLoopback(issuerUrl)) {
      return {
        kind: 'invalid',
        reason: `VITE_AUTH_ISSUER must be https outside loopback: ${rawIssuer}`,
      };
    }

    const rawClientId = env.VITE_AUTH_CLIENT_ID ?? DEFAULT_CLIENT_ID;
    if (rawClientId.trim() === '' || rawClientId !== rawClientId.trim()) {
      return {
        kind: 'invalid',
        reason:
          'VITE_AUTH_CLIENT_ID is blank or padded, and it is compared with the token\u2019s `aud` exactly',
      };
    }

    if (origin.trim() === '') {
      return {
        kind: 'invalid',
        reason: 'the page has no origin to return to after signing in',
      };
    }

    return {
      kind: 'configured',
      config: {
        issuer: rawIssuer,
        clientId: rawClientId,
        // The login server registers this per deployment, so it is derived
        // from wherever the page is actually served rather than configured a
        // second time and allowed to disagree.
        redirectUri: `${origin.replace(/\/+$/, '')}/`,
      },
    };
  },
);
