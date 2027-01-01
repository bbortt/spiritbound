// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * client/src/auth/authConfig.test.ts — what this build does and does not
 * accept as a login server.
 *
 * The strict cases are the point. The module compares the token's `iss` with
 * its allowlist by exact string, so a trailing slash or a stray space is not a
 * near miss that the server tidies up: it refuses every player, and it refuses
 * them with a message about the issuer rather than about this file.
 */

import { describe, expect, it } from 'vitest';
import { readAuthConfig } from './authConfig';
import { verifies, SwTraceables } from '../../../src/clew/traceables/clew';

const ISSUER = 'https://auth.spiritbound.timon-borter.ch/realms/spiritbound';
const ORIGIN = 'https://spiritbound.timon-borter.ch';

verifies(
  SwTraceables.SW_098_THE_CLIENT_SIGNS_IN_WITH_THE_LOGIN_SERVER_WHEN_ONE_IS_CONFIGURED,
  () => {
    describe('readAuthConfig', () => {
      it('reports no login server when the issuer is unset, which is how development runs', () => {
        expect(readAuthConfig({}, 'http://localhost:5173')).toEqual({
          kind: 'anonymous',
        });
      });

      it('treats a blank issuer as unset rather than as a misconfiguration', () => {
        expect(readAuthConfig({ VITE_AUTH_ISSUER: '   ' }, ORIGIN)).toEqual({
          kind: 'anonymous',
        });
      });

      it('accepts the deployed login server and defaults the client id', () => {
        expect(readAuthConfig({ VITE_AUTH_ISSUER: ISSUER }, ORIGIN)).toEqual({
          kind: 'configured',
          config: {
            issuer: ISSUER,
            clientId: 'spiritbound-client',
            redirectUri: `${ORIGIN}/`,
          },
        });
      });

      it('derives the redirect from the page, and does not double its slash', () => {
        const result = readAuthConfig(
          { VITE_AUTH_ISSUER: ISSUER },
          `${ORIGIN}/`,
        );
        expect(result).toMatchObject({
          config: { redirectUri: `${ORIGIN}/` },
        });
      });

      it('refuses an issuer with a trailing slash, which would match nothing', () => {
        const result = readAuthConfig(
          { VITE_AUTH_ISSUER: `${ISSUER}/` },
          ORIGIN,
        );
        expect(result.kind).toBe('invalid');
        expect(result).toMatchObject({
          reason: expect.stringMatching(/slash/),
        });
      });

      it('refuses a padded issuer for the same reason', () => {
        const result = readAuthConfig(
          { VITE_AUTH_ISSUER: ` ${ISSUER}` },
          ORIGIN,
        );
        expect(result.kind).toBe('invalid');
        expect(result).toMatchObject({
          reason: expect.stringMatching(/whitespace/),
        });
      });

      it('refuses something that is not a URL at all', () => {
        const result = readAuthConfig(
          { VITE_AUTH_ISSUER: 'auth.spiritbound.timon-borter.ch' },
          ORIGIN,
        );
        expect(result.kind).toBe('invalid');
      });

      it('refuses a plaintext issuer, because the token is a bearer credential', () => {
        const result = readAuthConfig(
          { VITE_AUTH_ISSUER: 'http://auth.example.com/realms/spiritbound' },
          ORIGIN,
        );
        expect(result.kind).toBe('invalid');
        expect(result).toMatchObject({
          reason: expect.stringMatching(/https/),
        });
      });

      it('allows a loopback issuer over http, so the flow can be exercised locally', () => {
        expect(
          readAuthConfig(
            { VITE_AUTH_ISSUER: 'http://localhost:8080/realms/spiritbound' },
            'http://localhost:5173',
          ).kind,
        ).toBe('configured');
      });

      it('refuses a blank or padded client id, which is compared with `aud` exactly', () => {
        for (const clientId of ['', '  ', 'spiritbound-client ']) {
          expect(
            readAuthConfig(
              { VITE_AUTH_ISSUER: ISSUER, VITE_AUTH_CLIENT_ID: clientId },
              ORIGIN,
            ).kind,
          ).toBe('invalid');
        }
      });

      it('honours a client id that differs from the default', () => {
        expect(
          readAuthConfig(
            { VITE_AUTH_ISSUER: ISSUER, VITE_AUTH_CLIENT_ID: 'playtest' },
            ORIGIN,
          ),
        ).toMatchObject({ config: { clientId: 'playtest' } });
      });

      it('refuses a page with no origin to return to', () => {
        expect(readAuthConfig({ VITE_AUTH_ISSUER: ISSUER }, '').kind).toBe(
          'invalid',
        );
      });
    });
  },
);
