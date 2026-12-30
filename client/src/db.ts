// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import {
  DbConnection,
  type ErrorContext,
  type EventContext,
  type SubscriptionHandle,
} from './generated/index';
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

export function connect(
  tokenStore?: TokenStore,
  onSubscribed?: (conn: DbConnection) => void,
): DbConnection {
  return DbConnection.builder()
    .withUri(DB_URI)
    .withDatabaseName(DB_NAME)
    .withToken(tokenStore?.get())
    .onConnect((conn, identity, token) => {
      console.log('[spacetime] connected:', identity.toHexString());
      tokenStore?.set(token);
      _subscribeSlice(conn, onSubscribed);
    })
    .onConnectError((_ctx, err) => {
      console.error('[spacetime] connect error:', err);
      if (String(err).includes('Unauthorized') && tokenStore?.get()) {
        console.warn('[spacetime] stale token — clearing and reloading');
        tokenStore.clear();
        window.location.reload();
      }
    })
    .onDisconnect((_ctx, err) => {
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
