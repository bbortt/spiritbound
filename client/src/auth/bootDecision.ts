// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * auth/bootDecision.ts — what the client does when the page loads.
 *
 * Pure: the URL's query, the stored session and the clock all arrive as
 * parameters. The browser shell in `auth/session.ts` performs whichever of
 * these the decision names, and nothing else decides.
 *
 * The decision is driven by configuration, not by probing the server. The
 * alternative — connect, be refused, then sign in — mints an anonymous
 * identity on the server for every boot, and shows the player a failed
 * connection before it shows them a login page.
 */

import { realizes, SwTraceables } from '../../../src/clew/traceables/clew';
import type { AuthConfig, AuthConfigResult } from './authConfig';
import { isWorthPresenting, EXPIRY_SKEW_SECONDS } from './tokenClaims';

/** The query parameters the login server sends back, if any. */
export type CallbackParams = {
  readonly code?: string | null;
  readonly state?: string | null;
  readonly error?: string | null;
  readonly errorDescription?: string | null;
};

export type BootDecision =
  /** No login server in this build: connect with no token. */
  | { readonly kind: 'play-anonymous' }
  /** This page load is the return leg: exchange the code for a token. */
  | { readonly kind: 'complete-sign-in'; readonly config: AuthConfig }
  /** A usable token is already held: connect with it. */
  | {
      readonly kind: 'play-signed-in';
      readonly config: AuthConfig;
      readonly token: string;
    }
  /** Send the player to the login server. */
  | { readonly kind: 'sign-in-required'; readonly config: AuthConfig }
  /** The login server refused or the player cancelled. */
  | {
      readonly kind: 'sign-in-failed';
      readonly config: AuthConfig;
      readonly error: string;
      readonly description: string | undefined;
    }
  /** This build cannot sign anyone in, and says so instead of trying. */
  | { readonly kind: 'misconfigured'; readonly reason: string };

export type BootInput = {
  readonly configResult: AuthConfigResult;
  readonly params: CallbackParams;
  readonly storedToken: string | null | undefined;
  /**
   * When the stored session says it expires, on this device's clock.
   *
   * Preferable to reading `exp` out of the token: the login server stamps
   * `exp` with its own clock, while `expires_at` is derived from `expires_in`
   * at the moment of signing in and so shares the device's. A machine running
   * five minutes fast would otherwise reject every token it is ever handed.
   */
  readonly storedExpiresAtMs?: number | null;
  readonly nowMs: number;
};

const _blank = (value: string | null | undefined): boolean =>
  value === null || value === undefined || value === '';

/**
 * Is this page load the return leg from the login server?
 *
 * The landing page asks before it draws. The player pressed its button one
 * redirect ago, so greeting them again would repeat a step they have already
 * taken — and the code in the address bar is good for this load only, so the
 * page would be standing in front of a sign-in that expires behind it.
 *
 * Deliberately the same two conditions `decideBoot` answers with
 * `sign-in-failed` and `complete-sign-in`: those are exactly the loads that
 * belong to a sign-in already under way.
 */
export const isSignInCallback = realizes(
  SwTraceables.SW_100_A_LANDING_PAGE_STANDS_BEFORE_THE_GAME,
  function isSignInCallback(params: CallbackParams): boolean {
    if (!_blank(params.error)) return true;
    return !_blank(params.code) && !_blank(params.state);
  },
);

export const decideBoot = realizes(
  SwTraceables.SW_098_THE_CLIENT_SIGNS_IN_WITH_THE_LOGIN_SERVER_WHEN_ONE_IS_CONFIGURED,
  function decideBoot(input: BootInput): BootDecision {
    const { configResult, params, storedToken, storedExpiresAtMs, nowMs } =
      input;

    // Checked first: a build that cannot produce an acceptable token must say
    // so at boot rather than send the player on a round trip that ends in a
    // refused websocket with no explanation.
    if (configResult.kind === 'invalid') {
      return { kind: 'misconfigured', reason: configResult.reason };
    }

    // Before the callback parameters on purpose. A development build has no
    // login server, so a `?code=` it happens to be loaded with belongs to
    // something else and must not start an exchange that cannot succeed.
    if (configResult.kind === 'anonymous') return { kind: 'play-anonymous' };

    const { config } = configResult;

    // An error takes precedence over a code, because the login server sends
    // one or the other and an error with a leftover code in the same URL is a
    // failure, not a success.
    if (!_blank(params.error)) {
      return {
        kind: 'sign-in-failed',
        config,
        error: params.error as string,
        description: _blank(params.errorDescription)
          ? undefined
          : (params.errorDescription as string),
      };
    }

    // Both, never just the code: `state` is what ties this redirect to the
    // request this client started, and the exchange is refused without it.
    if (!_blank(params.code) && !_blank(params.state)) {
      return { kind: 'complete-sign-in', config };
    }

    // The stored session's own expiry when it has one, because that clock and
    // this one agree; the token's `exp` only when there is nothing better.
    const usable =
      storedExpiresAtMs !== undefined && storedExpiresAtMs !== null
        ? storedExpiresAtMs > nowMs + EXPIRY_SKEW_SECONDS * 1000
        : isWorthPresenting(storedToken, nowMs);

    if (usable) {
      return { kind: 'play-signed-in', config, token: storedToken as string };
    }

    // Covers no token, an unreadable one, and an expired one alike: all three
    // are answered by signing in again, and telling them apart would only give
    // the player a different sentence for the same button.
    return { kind: 'sign-in-required', config };
  },
);
