// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import {
  DbConnection,
  type ErrorContext,
  type EventContext,
  type SubscriptionHandle,
} from './generated/index';
import { unauthorizedRecovery } from './auth/tokenStore';
import { markRestart } from './restart';
import {
  classifyTokenRejection,
  type ConnectionFailure,
} from './auth/connectionError';
export type { DbConnection, ErrorContext, EventContext, SubscriptionHandle };

export * from './generated/types';

// Baked in at build time by vite, so a deployed bundle talks to the host it
// was built for. Defaults are the local dev database (`pnpm db:start`), which
// is what `pnpm ui:start` with no .env file expects. See docs/DEPLOY.md.
const DB_URI = import.meta.env.VITE_DB_URI ?? 'ws://localhost:3000';
const DB_NAME = import.meta.env.VITE_DB_NAME ?? 'spiritbound';

export type TokenStore = {
  get(): string | undefined;
  set(token: string): void;
  clear(): void;
};

/**
 * Opens the connection.
 *
 * `onRefused` is how the module's gate reaches the player. A refused
 * connection completes its websocket upgrade first — the handshake answers
 * `101` — and the server then drops the TCP connection without sending a close
 * frame at all, so there is no close code and no reason to read: the refusal
 * is indistinguishable from the server going away, unless the client
 * remembers whether it was ever connected in the first place. Measured against
 * a gated database, whose log records the rejection the socket never carries.
 * Without this callback the only symptom is a game that never starts.
 *
 * The reason is carried because the two failures need different answers: the
 * gate refusing a token is fixed by signing in again, whereas a host that
 * never answered is not, and saying so would send the player to the login
 * server to repair something it never touched.
 */
export function connect(
  tokenStore?: TokenStore,
  onSubscribed?: (conn: DbConnection) => void,
  onRefused?: (failure: ConnectionFailure) => void,
): DbConnection {
  let established = false;
  // Set once something has been said about this connection, so the two
  // handlers that can both fire for one failure do not say it twice.
  let reported: ConnectionFailure | null = null;

  return DbConnection.builder()
    .withUri(DB_URI)
    .withDatabaseName(DB_NAME)
    .withToken(tokenStore?.get())
    .onConnect((conn, identity, token) => {
      established = true;
      console.log('[spacetime] connected:', identity.toHexString());
      // A signed-in store ignores this: the token the database issues belongs
      // to the identity it connected as, and storing it over the login
      // server's would lock the player out on their next reload — see the
      // token store for why it refuses the write.
      tokenStore?.set(token);
      _subscribeSlice(conn, onSubscribed);
    })
    .onConnectError((_ctx, err) => {
      console.error('[spacetime] connect error:', err);
      const rejection = classifyTokenRejection(err);
      // Only a 401 says this token is finished. A 403 is the server refusing
      // the connection, and for an anonymous player that token is the sole
      // record of their identity — clearing it strands every character they
      // have, so a 403 is reported and nothing is discarded.
      if (
        rejection === 'unauthorized' &&
        unauthorizedRecovery(tokenStore) === 'reload'
      ) {
        console.warn('[spacetime] stale token — clearing and reloading');
        // Marked, so the reload goes back into the game rather than stopping
        // at the landing page the player has already pressed past. Guarded
        // because blocked site data makes this throw, and the reload is what
        // actually recovers the session — a landing page after it is a far
        // smaller problem than no reload at all.
        try {
          markRestart(window.sessionStorage);
        } catch (error) {
          console.warn('[spacetime] session storage unavailable:', error);
        }
        window.location.reload();
        return;
      }
      // Anything that is not a 401 or a 403 is the host or the token
      // exchange failing, not the gate: the SDK fetches the websocket token
      // before it ever opens the socket, so this fires with no connection in
      // flight and nothing else on the page is listening for it.
      reported = rejection === null ? 'unreachable' : 'refused';
      onRefused?.(reported);
    })
    .onDisconnect((_ctx, err) => {
      if (!established) {
        if (reported !== null) return; // already said so, and how
        // Not a disconnect at all: the upgrade succeeded and the server
        // dropped the socket without a close frame, which is what a gate
        // refusal looks like from here.
        console.error(
          '[spacetime] connection refused before it was established',
        );
        reported = 'refused';
        onRefused?.('refused');
        return;
      }
      if (err) console.error('[spacetime] disconnected with error:', err);
      else console.log('[spacetime] disconnected');
    })
    .build();
}

function _subscribeSlice(
  conn: DbConnection,
  onSubscribed?: (conn: DbConnection) => void,
): SubscriptionHandle {
  // Card and item tables are in separate subscriptions so a failure there
  // doesn't break movement / combat.
  _subscribeCards(conn);
  _subscribeItems(conn);

  return conn
    .subscriptionBuilder()
    .onApplied(() => {
      console.log('[spacetime] subscription active');
      onSubscribed?.(conn);
    })
    .onError((ctx) => {
      const err = (ctx as any).event;
      console.error(
        '[spacetime] core subscription error:',
        err?.message ?? err,
      );
    })
    .subscribe([
      'SELECT * FROM character',
      'SELECT * FROM personal_spirit',
      'SELECT * FROM account_progress',
      'SELECT * FROM zone',
      'SELECT * FROM enemy',
      'SELECT * FROM card_definition',
    ]);
}

function _subscribeCards(conn: DbConnection): void {
  conn
    .subscriptionBuilder()
    .onApplied(() => console.log('[spacetime] card subscription active'))
    .onError((ctx) => {
      const err = (ctx as any).event;
      console.error(
        '[spacetime] card subscription error:',
        err?.message ?? err,
      );
    })
    .subscribe([
      'SELECT * FROM card_drop',
      'SELECT * FROM card_instance',
      'SELECT * FROM equipped_card',
    ]);
}

function _subscribeItems(conn: DbConnection): void {
  conn
    .subscriptionBuilder()
    .onApplied(() => console.log('[spacetime] item subscription active'))
    .onError((ctx) => {
      const err = (ctx as any).event;
      console.error(
        '[spacetime] item subscription error:',
        err?.message ?? err,
      );
    })
    .subscribe([
      'SELECT * FROM item_definition',
      'SELECT * FROM item_drop',
      'SELECT * FROM item_instance',
      'SELECT * FROM equipped_item',
    ]);
}

/**
 * Calls a reducer and reports a refusal in one place.
 *
 * The generated accessors return `Promise<void>` and reject when the reducer
 * throws a `SenderError`, so the bare `try`/`catch` this used to be caught only
 * a synchronous failure — which a promise-returning call never has. Every
 * server-side rejection became an unhandled rejection instead of the log line
 * below.
 *
 * `onError` lets a caller undo what it optimistically did for a cast the server
 * then refused; it runs after the log, for rejections and synchronous throws
 * alike.
 */
export function callReducer(
  name: string,
  fn: () => void | Promise<void>,
  onError?: (error: unknown) => void,
): void {
  const fail = (error: unknown) => {
    console.error(`[spacetime:reducer:${name}]`, error);
    onError?.(error);
  };
  try {
    void Promise.resolve(fn()).catch(fail);
  } catch (error) {
    fail(error);
  }
}
