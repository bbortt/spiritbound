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
import { classifyTokenRejection } from './connectionError';
import { verifies, SwTraceables } from '../../../src/clew/traceables/clew';

verifies(
  SwTraceables.SW_098_THE_CLIENT_SIGNS_IN_WITH_THE_LOGIN_SERVER_WHEN_ONE_IS_CONFIGURED,
  () => {
    describe('classifyTokenRejection', () => {
      it('recognises the message with a status text, as HTTP/1.1 reports it', () => {
        expect(
          classifyTokenRejection(
            new Error('Failed to verify token: 401 Unauthorized'),
          ),
        ).toBe('unauthorized');
      });

      it('recognises it with the status text empty, as HTTP/2 reports it', () => {
        expect(
          classifyTokenRejection(new Error('Failed to verify token: 401 ')),
        ).toBe('unauthorized');
      });

      it('separates a forbidden connection, which must never clear a token', () => {
        // The stored token is the only record of an anonymous identity, and
        // every character is keyed to it: a 403 from a proxy or a firewall
        // must be reported, not acted on.
        expect(
          classifyTokenRejection(new Error('Failed to verify token: 403 ')),
        ).toBe('forbidden');
      });

      it('reads a bare "Unauthorized" from anywhere else in the SDK', () => {
        expect(classifyTokenRejection('Unauthorized')).toBe('unauthorized');
      });

      it('leaves an unrelated failure alone, which must not clear a token', () => {
        expect(classifyTokenRejection(new Error('network error'))).toBe(null);
        expect(
          classifyTokenRejection(new Error('Failed to verify token: 500 ')),
        ).toBe(null);
        expect(classifyTokenRejection(undefined)).toBe(null);
        expect(classifyTokenRejection(null)).toBe(null);
      });

      it('does not match a status that merely starts with 401', () => {
        // `4011` is not `401`: a word boundary keeps an invented status out.
        expect(
          classifyTokenRejection(new Error('Failed to verify token: 4011 ')),
        ).toBe(null);
      });
    });
  },
);
