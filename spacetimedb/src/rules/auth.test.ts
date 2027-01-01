// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, expect, it } from 'vitest';

import { decideConnection, type AuthPolicy } from './auth';
import {
  verifies,
  ArchTraceables,
  ConTraceables,
} from '../../../src/clew/traceables/clew';

const ISSUER = 'https://auth.example.test/realms/spiritbound';
const OTHER_ISSUER = 'https://accounts.google.com';

const enforcing: AuthPolicy = {
  requireLogin: true,
  allowedIssuers: [ISSUER],
  audience: 'spiritbound-client',
};

const open: AuthPolicy = {
  requireLogin: false,
  allowedIssuers: [],
  audience: 'spiritbound-client',
};

const ours = {
  isInternal: false,
  isOwner: false,
  jwt: { issuer: ISSUER, audience: ['spiritbound-client'] },
};

verifies(
  ConTraceables.CON_054_A_CONNECTION_MUST_CARRY_A_TOKEN_FROM_AN_ALLOWED_ISSUER_FOR_THIS_AUDIENCE,
  () => {
    describe('decideConnection, with login required', () => {
      it('accepts our own issuer for our own audience', () => {
        expect(decideConnection(enforcing, ours)).toEqual({ allowed: true });
      });

      it('refuses a connection with no token at all', () => {
        const decision = decideConnection(enforcing, {
          isInternal: false,
          isOwner: false,
          jwt: null,
        });
        expect(decision.allowed).toBe(false);
        expect(decision).toMatchObject({
          reason: expect.stringMatching(/token/),
        });
      });

      it('refuses a valid token from an issuer we do not know', () => {
        // The signature verifies — the host fetched Google's JWKS and was
        // satisfied. Only this check stands between that token and an account.
        const decision = decideConnection(enforcing, {
          isInternal: false,
          isOwner: false,
          jwt: { issuer: OTHER_ISSUER, audience: ['spiritbound-client'] },
        });
        expect(decision.allowed).toBe(false);
        expect(decision).toMatchObject({
          reason: expect.stringContaining(OTHER_ISSUER),
        });
      });

      it('refuses our own issuer when the token was minted for another application', () => {
        const decision = decideConnection(enforcing, {
          isInternal: false,
          isOwner: false,
          jwt: { issuer: ISSUER, audience: ['some-other-client'] },
        });
        expect(decision.allowed).toBe(false);
      });

      it('accepts a token whose audience list contains ours among others', () => {
        expect(
          decideConnection(enforcing, {
            isInternal: false,
            isOwner: false,
            jwt: {
              issuer: ISSUER,
              audience: ['account', 'spiritbound-client'],
            },
          }),
        ).toEqual({ allowed: true });
      });

      it('refuses an issuer that differs only by a trailing slash', () => {
        // Identity is computed from the exact `iss`, so this is a different
        // person, not a formatting variation.
        const decision = decideConnection(enforcing, {
          isInternal: false,
          isOwner: false,
          jwt: { issuer: `${ISSUER}/`, audience: ['spiritbound-client'] },
        });
        expect(decision.allowed).toBe(false);
      });

      it('accepts an internal sender, which carries no token', () => {
        // Every repeating schedule in the module arrives this way. Checking it
        // would stop the damage ticker and the respawns.
        expect(
          decideConnection(enforcing, {
            isInternal: true,
            isOwner: false,
            jwt: null,
          }),
        ).toEqual({ allowed: true });
      });

      it('accepts the database owner, who cannot be allowlisted', () => {
        // The publisher's identity is server-issued, so it will never appear
        // in `allowedIssuers`. This hook runs before `_requireOwner`, so
        // without the exemption enforcing login would shut the operator out
        // of `seed_*`, `spawn_enemy` and `grant_xp` on their own database.
        expect(
          decideConnection(enforcing, {
            isInternal: false,
            isOwner: true,
            jwt: null,
          }),
        ).toEqual({ allowed: true });
      });

      it('honours any issuer on the allowlist, not just the first', () => {
        const policy: AuthPolicy = {
          ...enforcing,
          allowedIssuers: [OTHER_ISSUER, ISSUER],
        };
        expect(decideConnection(policy, ours)).toEqual({ allowed: true });
      });
    });
  },
);

verifies(
  ArchTraceables.ARCH_021_THE_ISSUER_ALLOWLIST_IS_OPERATOR_CONFIG_NOT_A_LITERAL,
  () => {
    describe('decideConnection, with login turned off', () => {
      it('accepts a connection with no token, which is how local development connects', () => {
        expect(
          decideConnection(open, {
            isInternal: false,
            isOwner: false,
            jwt: null,
          }),
        ).toEqual({ allowed: true });
      });

      it('accepts the host\u2019s own anonymous token, whose issuer is the local host', () => {
        expect(
          decideConnection(open, {
            isInternal: false,
            isOwner: false,
            jwt: { issuer: 'http://localhost:3000', audience: [] },
          }),
        ).toEqual({ allowed: true });
      });

      it('does not consult the allowlist at all', () => {
        expect(
          decideConnection(
            { requireLogin: false, allowedIssuers: [ISSUER], audience: 'x' },
            {
              isInternal: false,
              isOwner: false,
              jwt: { issuer: OTHER_ISSUER, audience: ['anything'] },
            },
          ),
        ).toEqual({ allowed: true });
      });
    });
  },
);
