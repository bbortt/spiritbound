// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * auth/connectionError.ts — recognising a rejected token in what the SDK
 * reports.
 *
 * The SDK raises `WebSocketTokenError` with the message
 * `Failed to verify token: ${status} ${statusText}`, built from a `fetch`
 * response. Browsers leave `statusText` empty over HTTP/2 and HTTP/3, which is
 * what the deployment serves, so matching the word "Unauthorized" alone finds
 * nothing there and the refusal is never reported to the player. The status
 * number is the part that is always present.
 */

import { realizes, SwTraceables } from '../../../src/clew/traceables/clew';

export const isUnauthorizedError = realizes(
  SwTraceables.SW_098_THE_CLIENT_SIGNS_IN_WITH_THE_LOGIN_SERVER_WHEN_ONE_IS_CONFIGURED,
  function isUnauthorizedError(error: unknown): boolean {
    const text = String(error);
    return (
      text.includes('Unauthorized') ||
      /Failed to verify token:\s*40[13]\b/.test(text)
    );
  },
);
