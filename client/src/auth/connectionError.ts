// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * auth/connectionError.ts — telling a stale token from a refused connection.
 *
 * The SDK raises `WebSocketTokenError` with the message
 * `Failed to verify token: ${status} ${statusText}`, built from a `fetch`
 * response. Browsers leave `statusText` empty over HTTP/2 and HTTP/3, which is
 * what the deployment serves, so matching the word "Unauthorized" alone finds
 * nothing there and the refusal is never reported to the player. The status
 * number is the part that is always present.
 *
 * The two 4xx answers mean opposite things, and conflating them loses data:
 *
 * - **401** — this token is no longer good. Dropping it and reloading is how
 *   the player gets a fresh one.
 * - **403** — the server will not let *this* connection in. For a build with
 *   no login server, the stored token is the only record of the anonymous
 *   identity, and every character is keyed to it. Clearing it on a 403 — a
 *   proxy, a firewall, a captive portal answering the token exchange — mints a
 *   new identity on the next connect and strands everything the old one held.
 */

import { realizes, SwTraceables } from '../../../src/clew/traceables/clew';

/** How the server answered a token it would not accept. */
export type TokenRejection = 'unauthorized' | 'forbidden';

/**
 * What to tell the player, as opposed to what to do about the token.
 *
 * Kept apart because they call for different actions: a refusal means sign in
 * again, while an unreachable host means wait or retry — and reporting the
 * second as the first sends a player to the login server to fix a problem the
 * login server never caused.
 */
export type ConnectionFailure = 'refused' | 'unreachable';

export const classifyTokenRejection = realizes(
  SwTraceables.SW_098_THE_CLIENT_SIGNS_IN_WITH_THE_LOGIN_SERVER_WHEN_ONE_IS_CONFIGURED,
  function classifyTokenRejection(error: unknown): TokenRejection | null {
    const text = String(error);

    const status = /Failed to verify token:\s*(\d{3})\b/.exec(text);
    if (status) {
      if (status[1] === '401') return 'unauthorized';
      if (status[1] === '403') return 'forbidden';
      return null;
    }

    // No status to read: only the word itself, and only the one that is
    // unambiguous about whose token is at fault.
    return text.includes('Unauthorized') ? 'unauthorized' : null;
  },
);
