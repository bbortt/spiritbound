// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * auth/tokenClaims.ts — reads a JWT's payload without verifying anything.
 *
 * This is a UX helper, not a security check. It answers "is this token worth
 * presenting", so the client can send the player to sign in again instead of
 * opening a websocket that will be closed. Every claim it returns is
 * attacker-controlled as far as this process is concerned: the signature is
 * checked by SpacetimeDB against the issuer's JWKS, and the issuer and
 * audience are checked by the module. Nothing here may be used to decide what
 * a player is allowed to do.
 *
 * Pure: `now` arrives as a parameter, and decoding uses only base64 and UTF-8.
 */

import { realizes, SwTraceables } from '../../../src/clew/traceables/clew';

export type TokenClaims = {
  readonly issuer: string | undefined;
  /** Normalised to a list: `aud` is a string when there is exactly one. */
  readonly audience: readonly string[];
  readonly subject: string | undefined;
  /** Seconds since the epoch, as JWTs count time. */
  readonly expiresAt: number | undefined;
};

/** Treat a token as spent this long before it actually expires. */
export const EXPIRY_SKEW_SECONDS = 30;

function _base64UrlDecode(segment: string): string | null {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  try {
    const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

/** The payload's claims, or null when this is not a readable JWT. */
export function readClaims(token: string): TokenClaims | null {
  const segments = token.split('.');
  if (segments.length !== 3) return null;

  const json = _base64UrlDecode(segments[1] ?? '');
  if (json === null) return null;

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (payload === null || typeof payload !== 'object') return null;

  const rawAudience = payload['aud'];
  const audience = Array.isArray(rawAudience)
    ? rawAudience.filter((a): a is string => typeof a === 'string')
    : typeof rawAudience === 'string'
      ? [rawAudience]
      : [];

  return {
    issuer: typeof payload['iss'] === 'string' ? payload['iss'] : undefined,
    audience,
    subject: typeof payload['sub'] === 'string' ? payload['sub'] : undefined,
    expiresAt:
      typeof payload['exp'] === 'number' && Number.isFinite(payload['exp'])
        ? payload['exp']
        : undefined,
  };
}

/**
 * Whether presenting this token is worth attempting.
 *
 * A token with no readable `exp` is treated as unusable rather than as
 * eternal: every token this client holds comes from the login server, which
 * always sets one, so an absent `exp` means the stored value is not the token
 * we think it is.
 */
export const isWorthPresenting = realizes(
  SwTraceables.SW_098_THE_CLIENT_SIGNS_IN_WITH_THE_LOGIN_SERVER_WHEN_ONE_IS_CONFIGURED,
  function isWorthPresenting(
    token: string | null | undefined,
    nowMs: number,
    skewSeconds: number = EXPIRY_SKEW_SECONDS,
  ): boolean {
    if (token === null || token === undefined || token === '') return false;

    const claims = readClaims(token);
    if (claims === null || claims.expiresAt === undefined) return false;

    return claims.expiresAt - skewSeconds > Math.floor(nowMs / 1000);
  },
);
