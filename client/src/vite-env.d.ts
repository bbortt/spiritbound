// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/// <reference types="vite/client" />

/**
 * The build-time configuration this client reads, declared so a typo in a
 * variable name is a compile error rather than an `undefined` that silently
 * changes behaviour — an unset `VITE_AUTH_ISSUER` means "no login server", so
 * a misspelt one would quietly ship a build that cannot sign anybody in.
 *
 * Every entry is optional: the defaults in `db.ts` and `auth/authConfig.ts`
 * are the local development setup, which is what `pnpm ui:start` expects with
 * no `.env` file at all. See `client/.env.example`.
 */
interface ImportMetaEnv {
  /** Websocket URI of the SpacetimeDB host. Must be `wss://` on an https page. */
  readonly VITE_DB_URI?: string;
  /** Database name, as passed to `spacetimedb-cli publish <name>`. */
  readonly VITE_DB_NAME?: string;
  /** The login server's issuer URL. Unset means no login server. */
  readonly VITE_AUTH_ISSUER?: string;
  /** OIDC client id, which is also the audience the module checks. */
  readonly VITE_AUTH_CLIENT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
