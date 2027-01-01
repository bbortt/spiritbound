// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * client/src/auth/connectionError.test.ts — recognising a rejected token.
 *
 * The empty-`statusText` case is the reason this exists. The deployment serves
 * HTTP/2, where browsers report no status text at all, so the message the SDK
 * builds carries the number and nothing else \u2014 and a check for the word
 * "Unauthorized" would silently stop reporting refusals on the one transport
 * that matters.
 */

import { describe, expect, it } from 'vitest';
import { isUnauthorizedError } from './connectionError';
import { verifies, SwTraceables } from '../../../src/clew/traceables/clew';

verifies(
  SwTraceables.SW_098_THE_CLIENT_SIGNS_IN_WITH_THE_LOGIN_SERVER_WHEN_ONE_IS_CONFIGURED,
  () => {
    describe('isUnauthorizedError', () => {
      it('recognises the message with a status text, as HTTP/1.1 reports it', () => {
        expect(
          isUnauthorizedError(
            new Error('Failed to verify token: 401 Unauthorized'),
          ),
        ).toBe(true);
      });

      it('recognises it with the status text empty, as HTTP/2 reports it', () => {
        expect(
          isUnauthorizedError(new Error('Failed to verify token: 401 ')),
        ).toBe(true);
      });

      it('recognises a forbidden token the same way', () => {
        expect(
          isUnauthorizedError(new Error('Failed to verify token: 403 ')),
        ).toBe(true);
      });

      it('recognises a bare "Unauthorized" from anywhere else in the SDK', () => {
        expect(isUnauthorizedError('Unauthorized')).toBe(true);
      });

      it('leaves an unrelated failure alone, which must not clear a token', () => {
        expect(isUnauthorizedError(new Error('network error'))).toBe(false);
        expect(
          isUnauthorizedError(new Error('Failed to verify token: 500 ')),
        ).toBe(false);
        expect(isUnauthorizedError(undefined)).toBe(false);
        expect(isUnauthorizedError(null)).toBe(false);
      });

      it('does not match a status that merely starts with 401', () => {
        // `4011` is not `401`: a word boundary keeps an invented status out.
        expect(
          isUnauthorizedError(new Error('Failed to verify token: 4011 ')),
        ).toBe(false);
      });
    });
  },
);
