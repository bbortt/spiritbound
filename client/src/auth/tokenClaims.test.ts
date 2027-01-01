// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * client/src/auth/tokenClaims.test.ts — reading a token the client holds.
 *
 * Nothing here verifies a signature, and the tests are written with unsigned
 * payloads on purpose: this module answers "is this worth presenting", and the
 * answer must not change with the signature, because SpacetimeDB is the only
 * thing that can check one.
 */

import { describe, expect, it } from 'vitest';
import {
  EXPIRY_SKEW_SECONDS,
  isWorthPresenting,
  readClaims,
} from './tokenClaims';
import { verifies, SwTraceables } from '../../../src/clew/traceables/clew';

const ISSUER = 'https://auth.spiritbound.timon-borter.ch/realms/spiritbound';

/**
 * A JWT-shaped string with the given payload and a signature that is noise.
 *
 * The payload is UTF-8 encoded before base64, as a real JWT is: `btoa` alone
 * throws on anything outside Latin-1, which is how the non-ASCII case below
 * found this helper before it found the decoder.
 */
function jwt(payload: Record<string, unknown>): string {
  const b64 = (value: unknown): string => {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return binary === ''
      ? ''
      : btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  return `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(payload)}.not-a-signature`;
}

const NOW_MS = 1_800_000_000_000;
const NOW_S = Math.floor(NOW_MS / 1000);

verifies(
  SwTraceables.SW_098_THE_CLIENT_SIGNS_IN_WITH_THE_LOGIN_SERVER_WHEN_ONE_IS_CONFIGURED,
  () => {
    describe('readClaims', () => {
      it('reads the claims the module checks', () => {
        expect(
          readClaims(
            jwt({
              iss: ISSUER,
              aud: ['spiritbound-client', 'account'],
              sub: 'abc-123',
              exp: NOW_S + 300,
            }),
          ),
        ).toEqual({
          issuer: ISSUER,
          audience: ['spiritbound-client', 'account'],
          subject: 'abc-123',
          expiresAt: NOW_S + 300,
        });
      });

      it('normalises a single-valued `aud`, which is a bare string in a JWT', () => {
        expect(readClaims(jwt({ aud: 'spiritbound-client' }))).toMatchObject({
          audience: ['spiritbound-client'],
        });
      });

      it('survives a payload with none of the claims', () => {
        expect(readClaims(jwt({}))).toEqual({
          issuer: undefined,
          audience: [],
          subject: undefined,
          expiresAt: undefined,
        });
      });

      it('ignores non-string entries in `aud` rather than carrying them', () => {
        expect(
          readClaims(jwt({ aud: ['spiritbound-client', 7, null] })),
        ).toMatchObject({ audience: ['spiritbound-client'] });
      });

      it('returns null for anything that is not a readable JWT', () => {
        expect(readClaims('')).toBeNull();
        expect(readClaims('two.segments')).toBeNull();
        expect(readClaims('a.b.c.d')).toBeNull();
        expect(readClaims('header.!!!not-base64!!!.sig')).toBeNull();
        expect(readClaims(`header.${btoa('not json')}.sig`)).toBeNull();
      });

      it('reads a payload containing non-ASCII text', () => {
        // The display name of a player who types their own language into the
        // login server. A byte-wise decode would mangle it and throw.
        expect(
          readClaims(jwt({ sub: 'u1', name: 'Tímon Börter \u{1f980}' })),
        ).toMatchObject({ subject: 'u1' });
      });
    });

    describe('isWorthPresenting', () => {
      it('accepts a token with time left on it', () => {
        expect(isWorthPresenting(jwt({ exp: NOW_S + 300 }), NOW_MS)).toBe(true);
      });

      it('refuses an expired token instead of opening a socket that closes', () => {
        expect(isWorthPresenting(jwt({ exp: NOW_S - 1 }), NOW_MS)).toBe(false);
      });

      it('refuses one that expires inside the skew, so a slow handshake still lands', () => {
        expect(
          isWorthPresenting(
            jwt({ exp: NOW_S + EXPIRY_SKEW_SECONDS - 1 }),
            NOW_MS,
          ),
        ).toBe(false);
        expect(
          isWorthPresenting(
            jwt({ exp: NOW_S + EXPIRY_SKEW_SECONDS + 1 }),
            NOW_MS,
          ),
        ).toBe(true);
      });

      it('refuses a token with no expiry, which is not a token from the login server', () => {
        expect(isWorthPresenting(jwt({ iss: ISSUER }), NOW_MS)).toBe(false);
      });

      it('refuses an absent, empty or unreadable token', () => {
        expect(isWorthPresenting(null, NOW_MS)).toBe(false);
        expect(isWorthPresenting(undefined, NOW_MS)).toBe(false);
        expect(isWorthPresenting('', NOW_MS)).toBe(false);
        expect(isWorthPresenting('not-a-jwt', NOW_MS)).toBe(false);
      });
    });
  },
);
