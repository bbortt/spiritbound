// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * auth/session.ts — the browser shell around the boot decision.
 *
 * Everything decidable lives in `bootDecision.ts` and `authConfig.ts`, which
 * are pure and tested. This file is the part that cannot be: it talks to
 * `window`, to `localStorage` and to the login server, and it is proven by
 * signing in against the deployed realm rather than by a unit test.
 *
 * The protocol itself is `oidc-client-ts`, not hand-rolled. Authorization code
 * with PKCE, `state`, nonce, discovery and token refresh are exactly the code
 * that should not be written twice, and the client is a public one, so the
 * code verifier is the only thing standing between an intercepted redirect and
 * someone else's token.
 */

import {
  ErrorResponse,
  UserManager,
  WebStorageStateStore,
  type User,
} from 'oidc-client-ts';
import { realizes, SwTraceables } from '../../../src/clew/traceables/clew';
import { showLoginScreen } from '../ui/LoginScreen';
import type { TokenStore } from '../db';
import { readAuthConfig, type AuthConfig, type AuthEnv } from './authConfig';
import type { ConnectionFailure } from './connectionError';
import {
  decideBoot,
  isSignInCallback,
  type CallbackParams,
} from './bootDecision';
import { anonymousTokenStore, signedInTokenStore } from './tokenStore';

/** How this boot was asked for. */
export type BootOptions = {
  /**
   * The player pressed a button to get here, so a sign-in that is required
   * should start rather than ask again.
   */
  readonly startedByPlayer?: boolean;
};

/** What the caller does next. */
export type AuthBoot =
  /** Start the game with this token store. */
  | { readonly kind: 'play'; readonly tokenStore: TokenStore }
  /** A redirect or a login screen owns the page now; do not start the game. */
  | { readonly kind: 'halted' };

let _manager: UserManager | null = null;
let _user: User | null = null;
let _config: AuthConfig | null = null;

/** One pending renew retry, so a flapping network cannot queue them up. */
let _renewRetry: ReturnType<typeof setTimeout> | null = null;
const RENEW_RETRY_MS = 5_000;

function _createManager(config: AuthConfig): UserManager {
  const manager = new UserManager({
    authority: config.issuer,
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    post_logout_redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: 'openid profile email',
    // localStorage, not the default sessionStorage: a reload of a playtest
    // should not cost the player another round trip to the login server.
    userStore: new WebStorageStateStore({ store: window.localStorage }),
    // The access token lives about five minutes. SpacetimeDB checks expiry
    // only when a token is presented, so an open connection survives it — but
    // a reconnect does not, and that is what this keeps alive.
    automaticSilentRenew: true,
    // Without this the discovery and code-exchange fetches have no abort at
    // all: an authority that accepts connections and then never answers leaves
    // `bootAuth` waiting indefinitely on a page that has drawn nothing.
    requestTimeoutInSeconds: 10,
  });
  manager.events.addUserLoaded((user) => {
    _user = user;
  });
  manager.events.addUserUnloaded(() => {
    _user = null;
  });
  // The renew service gives up after the first failure and never schedules
  // another attempt, so a wifi blip or a Keycloak restart at the moment the
  // five-minute token is due would end the session while the player is still
  // in the game. Retrying here is what keeps the connection alive; the only
  // failure worth stopping for is the login server itself refusing, which
  // will not clear on its own.
  manager.events.addSilentRenewError((error) => {
    if (_isTerminalRenewError(error)) {
      console.warn(
        '[auth] login server refused the session:',
        _describe(error),
      );
      return;
    }
    _retryRenew(manager);
  });
  return manager;
}

/** `invalid_grant` and friends: the login server has ended this session. */
function _isTerminalRenewError(error: unknown): boolean {
  if (!(error instanceof ErrorResponse)) return false;
  return /^(invalid_grant|invalid_token|unauthorized)$/.test(error.error ?? '');
}

function _describe(error: unknown): string {
  if (error instanceof ErrorResponse) return error.error ?? error.message;
  return error instanceof Error ? error.message : String(error);
}

/**
 * Try again in a moment, and keep trying until it works or is refused.
 *
 * The rescheduling has to happen in this call's own rejection handler: only
 * the silent-renew service raises `silentRenewError`, and a direct
 * `signinSilent()` simply rejects — so relying on the event would make the
 * retry happen exactly once and then stop for good.
 */
function _retryRenew(manager: UserManager): void {
  if (_renewRetry !== null) return; // one attempt in flight, not a pile-up
  _renewRetry = setTimeout(() => {
    _renewRetry = null;
    void manager.signinSilent().catch((error) => {
      if (_isTerminalRenewError(error)) {
        console.warn(
          '[auth] login server refused the session:',
          _describe(error),
        );
        return;
      }
      _retryRenew(manager);
    });
  }, RENEW_RETRY_MS);
}

/** The current access token, read live so a renewed one is picked up. */
export function currentAccessToken(): string | undefined {
  return _user?.access_token;
}

/**
 * Is this page load the return leg from the login server?
 *
 * The reading of the address bar lives here, with the rest of what cannot be
 * pure; `isSignInCallback` is what decides.
 */
export function isReturningFromLoginServer(): boolean {
  return isSignInCallback(_paramsFrom(window.location.search));
}

function _paramsFrom(search: string): CallbackParams {
  const query = new URLSearchParams(search);
  return {
    code: query.get('code'),
    state: query.get('state'),
    error: query.get('error'),
    errorDescription: query.get('error_description'),
  };
}

/**
 * Removes the authorization code from the address bar.
 *
 * Not cosmetic: the code and state stay in history and in any referrer
 * otherwise, and a reload would re-run an exchange that the login server has
 * already spent, which fails and looks like a broken game.
 */
function _clearCallbackFromUrl(): void {
  window.history.replaceState(
    {},
    document.title,
    window.location.pathname + window.location.hash,
  );
}

function _signIn(): void {
  void _manager?.signinRedirect().catch((error: unknown) => {
    console.error('[auth] could not reach the login server:', error);
    showLoginScreen({
      headline: 'The login server is not answering',
      detail: 'Check the connection and try again.',
      actionLabel: 'Try again',
      onAction: _signIn,
    });
  });
}

/**
 * Called when a connection is closed before it was ever established, which is
 * how the module's refusal arrives: the upgrade succeeds and the server then
 * drops the connection without a close frame, so nothing reaches the browser
 * that says why. The server's own log has the reason; the player's browser
 * never does, which is why the text below cannot quote it.
 */
export function reportConnectionRefused(
  failure: ConnectionFailure = 'refused',
): void {
  // Nothing answered at all. Sending this player to the login server would
  // ask them to fix a problem the login server never caused, and it would
  // hide the one useful fact: the host is not reachable.
  if (failure === 'unreachable') {
    showLoginScreen({
      headline: 'Could not reach the game server',
      detail:
        'The server did not answer. It may be restarting, or this device may have lost its connection.',
      actionLabel: 'Try again',
      onAction: () => window.location.reload(),
    });
    return;
  }

  if (_config === null) {
    console.error(
      '[auth] the server refused this connection, and this build has no login server configured',
    );
    return;
  }
  showLoginScreen({
    headline: 'The server refused this session',
    detail:
      'This server did not accept your sign-in. Signing in again usually fixes it; if it does not, the server may not be accepting players yet.',
    actionLabel: 'Sign in again',
    onAction: _signIn,
  });
}

export const bootAuth = realizes(
  SwTraceables.SW_098_THE_CLIENT_SIGNS_IN_WITH_THE_LOGIN_SERVER_WHEN_ONE_IS_CONFIGURED,
  async function bootAuth(
    env: AuthEnv,
    opts: BootOptions = {},
  ): Promise<AuthBoot> {
    const configResult = readAuthConfig(env, window.location.origin);

    // Short-circuited before anything is constructed: a development build must
    // not depend on a login server existing, not even to ask it a question.
    if (configResult.kind === 'anonymous') {
      return {
        kind: 'play',
        tokenStore: anonymousTokenStore(window.localStorage),
      };
    }

    if (configResult.kind === 'configured') {
      _config = configResult.config;
      _manager = _createManager(configResult.config);
      // A stored user that cannot be read is not a session. Letting `getUser`
      // throw here would reject `boot()`, which starts nothing else, so one
      // truncated localStorage entry meant a permanent blank page.
      try {
        _user = await _manager.getUser();
      } catch (error) {
        console.warn(
          '[auth] stored session unreadable, starting signed out:',
          error,
        );
        _user = null;
      }

      // An expired access token with a live refresh token is still a session.
      // oidc-client-ts will not renew it for us — its expiring timer is
      // cancelled for a user who is already expired — so without this every
      // reload of a tab left open for five minutes asks the player to sign in
      // again while their refresh token sits there unused.
      if (_user?.expired && _user.refresh_token) {
        try {
          _user = (await _manager.signinSilent()) ?? _user;
        } catch (error) {
          // Falls through to `decideBoot`, which will send the player to the
          // login server — correct, because the refresh token was refused.
          console.warn('[auth] stored session could not be renewed:', error);
        }
      }
    }

    const decision = decideBoot({
      configResult,
      params: _paramsFrom(window.location.search),
      storedToken: _user?.access_token,
      storedExpiresAtMs: _user?.expires_at,
      nowMs: Date.now(),
    });

    switch (decision.kind) {
      case 'play-anonymous':
        return {
          kind: 'play',
          tokenStore: anonymousTokenStore(window.localStorage),
        };

      case 'misconfigured':
        // No action offered: nothing the player does can fix a build.
        console.error('[auth] misconfigured:', decision.reason);
        showLoginScreen({
          headline: 'This build cannot sign you in',
          detail: decision.reason,
        });
        return { kind: 'halted' };

      case 'complete-sign-in':
        try {
          _user = await _manager!.signinRedirectCallback();
          _clearCallbackFromUrl();
          return {
            kind: 'play',
            tokenStore: signedInTokenStore(currentAccessToken),
          };
        } catch (error) {
          // A spent code, a stale `state`, a clock far enough out to fail the
          // nonce — all recover by starting the flow again, so the URL has to
          // be cleaned first or the same dead code is retried forever.
          console.error('[auth] sign-in could not be completed:', error);
          _clearCallbackFromUrl();
          showLoginScreen({
            headline: 'That sign-in did not complete',
            detail: 'The login server sent something this page could not use.',
            actionLabel: 'Sign in again',
            onAction: _signIn,
          });
          return { kind: 'halted' };
        }

      case 'play-signed-in':
        return {
          kind: 'play',
          tokenStore: signedInTokenStore(currentAccessToken),
        };

      case 'sign-in-failed':
        // The error and its description are read out of the URL, so anyone can
        // choose them: a crafted link would otherwise put an attacker's
        // sentence on the game's own origin, under a heading the player has no
        // reason to distrust — and this page then removes the evidence from
        // the address bar. They go to the console, where a developer can read
        // them and no player is being addressed.
        console.error(
          '[auth] the login server refused the sign-in:',
          decision.error,
          decision.description ?? '',
        );
        _clearCallbackFromUrl();
        showLoginScreen({
          headline: 'The login server turned you away',
          detail: 'That sign-in was not accepted. Try again.',
          actionLabel: 'Try again',
          onAction: _signIn,
        });
        return { kind: 'halted' };

      case 'sign-in-required':
        // A button rather than an immediate redirect: an automatic one makes
        // the page unreachable when the login server is down, and a player who
        // lands here from a bookmark deserves to see where they are going.
        //
        // Unless the player has just pressed one. The landing page answers
        // both concerns — it is the reachable page, and pressing its button is
        // saying where they want to go — so a second button here would only be
        // a step between them and the login server. An unreachable login
        // server is still reported: `_signIn` puts up its own screen.
        if (opts.startedByPlayer) {
          _signIn();
          return { kind: 'halted' };
        }
        showLoginScreen({
          headline: 'spiritbound',
          detail: 'Sign in to play.',
          actionLabel: 'Sign in',
          onAction: _signIn,
        });
        return { kind: 'halted' };
    }
  },
);
