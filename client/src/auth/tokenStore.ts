// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * auth/tokenStore.ts — which token the connection presents, and what may be
 * written back over it.
 *
 * SpacetimeDB hands every connection a token for the identity it connected as,
 * and the SDK offers it on `onConnect`. An anonymous player has to keep that
 * token, because it is the only record of which identity their characters
 * belong to. A signed-in player must never keep it: it would replace the
 * login server's token with one the module refuses, and the lockout appears
 * on the next reload rather than now.
 */

import { realizes, ConTraceables } from '../../../src/clew/traceables/clew';
import type { TokenStore } from '../db';

/** The slice of `localStorage` this uses, so a test needs no DOM. */
export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export const ANONYMOUS_TOKEN_KEY = 'sb_token';

/**
 * Where the chosen store is handed to the scenes.
 *
 * Phaser's registry rather than a module-level singleton, so the scene reads
 * it from the game it belongs to: `client/src/preview.ts` builds scenes
 * without booting the login flow at all, and hidden global state would give it
 * whatever the last caller left behind.
 */
export const TOKEN_STORE_KEY = 'authTokenStore';

/**
 * Development and any server with login turned off: persist whatever the
 * database issues, so a reload comes back as the same player.
 */
export function anonymousTokenStore(storage: StorageLike): TokenStore {
  return {
    get: (): string | undefined =>
      storage.getItem(ANONYMOUS_TOKEN_KEY) ?? undefined,
    set: (token: string): void => {
      storage.setItem(ANONYMOUS_TOKEN_KEY, token);
    },
    clear: (): void => {
      storage.removeItem(ANONYMOUS_TOKEN_KEY);
    },
  };
}

/**
 * A signed-in player: the token comes from the login server's session and
 * nothing the database returns is written anywhere.
 *
 * `clear` is deliberately inert too. The SDK clears the store when it believes
 * a token is stale, and the login server's session is not the SDK's to
 * discard. There is no sign-out yet, so the only way out of a session is the
 * login server's own; that belongs with an account screen rather than here.
 */
export const signedInTokenStore = realizes(
  ConTraceables.CON_055_A_LOGIN_SERVER_TOKEN_IS_NEVER_REPLACED_BY_A_SERVER_ISSUED_ONE,
  function signedInTokenStore(
    accessToken: () => string | undefined,
  ): TokenStore {
    return {
      get: accessToken,
      set: (): void => {
        /* the login server owns this token */
      },
      clear: (): void => {
        /* signing out is not the connection's decision */
      },
    };
  },
);

/**
 * What to do when the database calls a token unauthorized.
 *
 * An anonymous player recovers by forgetting the token and reloading, which
 * gets them a fresh identity. A signed-in player cannot: their store keeps the
 * login server's token through `clear()` on purpose, so reloading would
 * present the same rejected token again, be refused again, and reload again —
 * a loop with no exit and no message. Whether the store actually forgot
 * anything is therefore the test, rather than which kind of store it is.
 */
export const unauthorizedRecovery = realizes(
  ConTraceables.CON_055_A_LOGIN_SERVER_TOKEN_IS_NEVER_REPLACED_BY_A_SERVER_ISSUED_ONE,
  function unauthorizedRecovery(
    store: TokenStore | undefined,
  ): 'reload' | 'report' {
    if (store === undefined || store.get() === undefined) return 'report';
    store.clear();
    return store.get() === undefined ? 'reload' : 'report';
  },
);
