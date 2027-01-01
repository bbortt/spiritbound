// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * client/src/auth/tokenStore.test.ts — what may be written over the token the
 * connection presents.
 *
 * The signed-in case is the one with teeth. SpacetimeDB returns a token for
 * the identity it connected as, and the SDK offers it on every `onConnect`;
 * storing it would replace a credential the module accepts with one it
 * refuses, and the session that did so keeps working, so the lockout surfaces
 * on the next reload with nothing to connect it to its cause.
 */

import { describe, expect, it } from 'vitest';
import {
  ANONYMOUS_TOKEN_KEY,
  anonymousTokenStore,
  signedInTokenStore,
  unauthorizedRecovery,
  type StorageLike,
} from './tokenStore';
import { verifies, ConTraceables } from '../../../src/clew/traceables/clew';

function fakeStorage(seed: Record<string, string> = {}): StorageLike & {
  readonly contents: Record<string, string>;
} {
  const contents: Record<string, string> = { ...seed };
  return {
    contents,
    getItem: (key) => contents[key] ?? null,
    setItem: (key, value) => {
      contents[key] = value;
    },
    removeItem: (key) => {
      delete contents[key];
    },
  };
}

verifies(
  ConTraceables.CON_055_A_LOGIN_SERVER_TOKEN_IS_NEVER_REPLACED_BY_A_SERVER_ISSUED_ONE,
  () => {
    describe('signedInTokenStore', () => {
      it('presents the login server\u2019s token', () => {
        const store = signedInTokenStore(() => 'keycloak-token');
        expect(store.get()).toBe('keycloak-token');
      });

      it('keeps presenting the session token after the database offers its own', () => {
        const storage = fakeStorage();
        const store = signedInTokenStore(() => 'keycloak-token');

        store.set('spacetimedb-issued-token');

        expect(store.get()).toBe('keycloak-token');
        expect(storage.contents).toEqual({});
      });

      it('does not discard the session when the SDK clears its store', () => {
        let session: string | undefined = 'keycloak-token';
        const store = signedInTokenStore(() => session);

        store.clear();

        expect(store.get()).toBe('keycloak-token');
        expect(session).toBe('keycloak-token');
      });

      it('reports no token once the session itself is gone', () => {
        const store = signedInTokenStore(() => undefined);
        expect(store.get()).toBeUndefined();
      });
    });

    describe('anonymousTokenStore', () => {
      it('persists the database\u2019s token, which is the only record of the identity', () => {
        const storage = fakeStorage();
        const store = anonymousTokenStore(storage);

        store.set('spacetimedb-issued-token');

        expect(store.get()).toBe('spacetimedb-issued-token');
        expect(storage.contents[ANONYMOUS_TOKEN_KEY]).toBe(
          'spacetimedb-issued-token',
        );
      });

      it('returns a token stored by an earlier session', () => {
        const store = anonymousTokenStore(
          fakeStorage({ [ANONYMOUS_TOKEN_KEY]: 'from-last-time' }),
        );
        expect(store.get()).toBe('from-last-time');
      });

      it('reports nothing when there has been no session yet', () => {
        expect(anonymousTokenStore(fakeStorage()).get()).toBeUndefined();
      });

      it('forgets the identity on clear, which is how a stale token recovers', () => {
        const storage = fakeStorage({ [ANONYMOUS_TOKEN_KEY]: 'stale' });
        const store = anonymousTokenStore(storage);

        store.clear();

        expect(store.get()).toBeUndefined();
        expect(storage.contents).toEqual({});
      });
    });

    describe('unauthorizedRecovery', () => {
      it('reloads an anonymous player, whose stale token it has just discarded', () => {
        const storage = fakeStorage({ [ANONYMOUS_TOKEN_KEY]: 'stale' });

        expect(unauthorizedRecovery(anonymousTokenStore(storage))).toBe(
          'reload',
        );
        expect(storage.contents).toEqual({});
      });

      it('reports rather than reloads a signed-in player, which would loop forever', () => {
        // `clear()` keeps the login server's token on purpose, so a reload
        // would present the same rejected token and be refused again.
        expect(unauthorizedRecovery(signedInTokenStore(() => 'keycloak'))).toBe(
          'report',
        );
      });

      it('reports when there was no token to blame', () => {
        expect(unauthorizedRecovery(anonymousTokenStore(fakeStorage()))).toBe(
          'report',
        );
        expect(unauthorizedRecovery(undefined)).toBe('report');
      });
    });
  },
);
