// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * client/src/auth/bootDecision.test.ts — every way a page load can begin.
 *
 * The ordering cases carry the weight: a development build must ignore a
 * callback it cannot complete, and an error must beat a leftover code in the
 * same URL.
 */

import { describe, expect, it } from 'vitest';
import { decideBoot, isSignInCallback } from './bootDecision';
import type { AuthConfig, AuthConfigResult } from './authConfig';
import { verifies, SwTraceables } from '../../../src/clew/traceables/clew';

const config: AuthConfig = {
  issuer: 'https://auth.spiritbound.timon-borter.ch/realms/spiritbound',
  clientId: 'spiritbound-client',
  redirectUri: 'https://spiritbound.timon-borter.ch/',
};
const configured: AuthConfigResult = { kind: 'configured', config };
const anonymous: AuthConfigResult = { kind: 'anonymous' };

const NOW_MS = 1_800_000_000_000;
const NOW_S = Math.floor(NOW_MS / 1000);

function jwt(payload: Record<string, unknown>): string {
  const b64 = (value: unknown): string =>
    btoa(JSON.stringify(value))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  return `${b64({ alg: 'RS256' })}.${b64(payload)}.sig`;
}

const live = jwt({ exp: NOW_S + 300 });

const boot = (over: Partial<Parameters<typeof decideBoot>[0]>) =>
  decideBoot({
    configResult: configured,
    params: {},
    storedToken: null,
    nowMs: NOW_MS,
    ...over,
  });

verifies(
  SwTraceables.SW_098_THE_CLIENT_SIGNS_IN_WITH_THE_LOGIN_SERVER_WHEN_ONE_IS_CONFIGURED,
  () => {
    describe('decideBoot', () => {
      it('plays anonymously when this build has no login server', () => {
        expect(boot({ configResult: anonymous })).toEqual({
          kind: 'play-anonymous',
        });
      });

      it('ignores a callback a development build could never complete', () => {
        // A `?code=` on a localhost page belongs to something else. Starting an
        // exchange against a login server that is not configured would fail,
        // and the game would not start.
        expect(
          boot({
            configResult: anonymous,
            params: { code: 'abc', state: 'xyz' },
          }),
        ).toEqual({ kind: 'play-anonymous' });
      });

      it('refuses to start at all when the configuration could only be refused', () => {
        expect(
          boot({
            configResult: {
              kind: 'invalid',
              reason: 'issuer ends with a slash',
            },
          }),
        ).toEqual({
          kind: 'misconfigured',
          reason: 'issuer ends with a slash',
        });
      });

      it('completes the sign-in when the login server sends a code back', () => {
        expect(boot({ params: { code: 'abc', state: 'xyz' } })).toEqual({
          kind: 'complete-sign-in',
          config,
        });
      });

      it('does not start an exchange for a code with no state', () => {
        // `state` is what ties the redirect to the request this tab made; the
        // exchange is refused without it, so asking for one is pointless.
        expect(boot({ params: { code: 'abc' } })).toEqual({
          kind: 'sign-in-required',
          config,
        });
      });

      it('reports a failed sign-in rather than looping back to the login server', () => {
        expect(
          boot({
            params: {
              error: 'access_denied',
              errorDescription: 'the player cancelled',
            },
          }),
        ).toEqual({
          kind: 'sign-in-failed',
          config,
          error: 'access_denied',
          description: 'the player cancelled',
        });
      });

      it('takes an error over a code that arrived in the same URL', () => {
        expect(
          boot({
            params: { error: 'invalid_request', code: 'abc', state: 'x' },
          }),
        ).toMatchObject({ kind: 'sign-in-failed', error: 'invalid_request' });
      });

      it('carries no description when the login server sent none', () => {
        expect(boot({ params: { error: 'server_error' } })).toMatchObject({
          description: undefined,
        });
      });

      it('plays with a stored token that still has time on it', () => {
        expect(boot({ storedToken: live })).toEqual({
          kind: 'play-signed-in',
          config,
          token: live,
        });
      });

      it('sends an expired session back to the login server', () => {
        expect(boot({ storedToken: jwt({ exp: NOW_S - 1 }) })).toEqual({
          kind: 'sign-in-required',
          config,
        });
      });

      it('trusts the stored expiry when the two clocks disagree', () => {
        // The login server stamps `exp` with its own clock while `expires_at`
        // comes from `expires_in` measured here, so a device running five
        // minutes fast would reject every token it is ever handed if only the
        // claim were read — and send the player to sign in on every reload.
        const fastClock = jwt({ exp: NOW_S - 120 });
        expect(
          boot({ storedToken: fastClock, storedExpiresAtMs: NOW_MS + 180_000 }),
        ).toEqual({
          kind: 'play-signed-in',
          config,
          token: fastClock,
        });
      });

      it('sends the player back when this clock says the session is over', () => {
        // The same value the other way round: a token whose claim still looks
        // live cannot rescue a session the device already knows has ended.
        expect(
          boot({ storedToken: live, storedExpiresAtMs: NOW_MS - 60_000 }),
        ).toEqual({
          kind: 'sign-in-required',
          config,
        });
      });

      it('sends an unreadable stored value back to the login server', () => {
        expect(boot({ storedToken: 'garbage' })).toEqual({
          kind: 'sign-in-required',
          config,
        });
      });

      it('prefers the callback over a token it already holds', () => {
        // The player has just signed in as somebody else. Presenting the old
        // token would silently keep the old account.
        expect(
          boot({ storedToken: live, params: { code: 'abc', state: 'xyz' } }),
        ).toMatchObject({ kind: 'complete-sign-in' });
      });

      it('asks for a sign-in when nothing is held and nothing came back', () => {
        expect(boot({})).toEqual({ kind: 'sign-in-required', config });
      });
    });
  },
);

verifies(SwTraceables.SW_100_A_LANDING_PAGE_STANDS_BEFORE_THE_GAME, () => {
  describe('the return leg from the login server', () => {
    it('is a code and a state together', () => {
      expect(isSignInCallback({ code: 'abc', state: 'xyz' })).toBe(true);
    });

    it('is an error on its own, and beats a leftover code', () => {
      expect(isSignInCallback({ error: 'access_denied' })).toBe(true);
      expect(isSignInCallback({ error: 'access_denied', code: 'abc' })).toBe(
        true,
      );
    });

    it('is not a code without the state that ties it to this client', () => {
      // The exchange is refused without `state`, so the landing page is still
      // the right thing to show: nothing is waiting to be completed.
      expect(isSignInCallback({ code: 'abc' })).toBe(false);
      expect(isSignInCallback({ state: 'xyz' })).toBe(false);
    });

    it('is not an ordinary load', () => {
      expect(isSignInCallback({})).toBe(false);
      expect(isSignInCallback({ code: '', state: '', error: null })).toBe(
        false,
      );
    });
  });
});
