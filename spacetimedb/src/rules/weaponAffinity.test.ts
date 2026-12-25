// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, it, expect } from 'vitest';
import { resolveWeaponAffinities } from './weaponAffinity';
import { verifies, SwTraceables } from '../../../src/clew/traceables/clew';

/** Deliberately not the shipped 0.15 — the rule must not depend on it. */
const BARE_MAGIC = 0.2;

verifies(
  SwTraceables.SW_069_A_WEAPON_SCALES_EACH_SCHOOL_BY_ITS_OWN_AFFINITY_NOT_BY_A_SCHOOL_MATCH,
  () => {
    describe('resolveWeaponAffinities', () => {
      it('passes an equipped weapon its own declared pair, untouched', () => {
        expect(
          resolveWeaponAffinities(
            { physicalAffinity: 1, magicAffinity: 0.1 },
            BARE_MAGIC,
          ),
        ).toEqual({ physical: 1, magical: 0.1 });
      });

      // The case the pair exists for: a sword that favours magic, which one
      // school enum per item cannot say.
      it('passes a pair that disagrees with any single school', () => {
        expect(
          resolveWeaponAffinities(
            { physicalAffinity: 0.8, magicAffinity: 0.6 },
            BARE_MAGIC,
          ),
        ).toEqual({ physical: 0.8, magical: 0.6 });
      });

      it('keeps a declared zero rather than substituting the bare-handed figure', () => {
        expect(
          resolveWeaponAffinities(
            { physicalAffinity: 1, magicAffinity: 0 },
            BARE_MAGIC,
          ),
        ).toEqual({ physical: 1, magical: 0 });
      });

      it('clamps a negative declaration rather than paying the attacker', () => {
        expect(
          resolveWeaponAffinities(
            { physicalAffinity: -1, magicAffinity: -1 },
            BARE_MAGIC,
          ),
        ).toEqual({ physical: 0, magical: 0 });
      });

      describe('bare-handed', () => {
        it('scales physical fully and magic by the configured figure', () => {
          for (const empty of [null, undefined])
            expect(resolveWeaponAffinities(empty, BARE_MAGIC)).toEqual({
              physical: 1,
              magical: BARE_MAGIC,
            });
        });

        // An unarmed 1.0 would make empty hands the caster's best main-hand,
        // beating every weapon that passes a share of a school it is not made
        // of. The config schema holds it below one; this is the consequence.
        it('never scales magic as well as a weapon made for it', () => {
          const bare = resolveWeaponAffinities(null, BARE_MAGIC);
          const staff = resolveWeaponAffinities(
            { physicalAffinity: 0.3, magicAffinity: 1 },
            BARE_MAGIC,
          );
          expect(bare.magical).toBeLessThan(staff.magical);
        });

        it('is beaten by a weapon that declares it carries no magic at all', () => {
          const bare = resolveWeaponAffinities(null, BARE_MAGIC);
          const suppressing = resolveWeaponAffinities(
            { physicalAffinity: 1, magicAffinity: 0 },
            BARE_MAGIC,
          );
          expect(suppressing.magical).toBeLessThan(bare.magical);
        });

        it('clamps a negative bare-handed figure to zero', () => {
          expect(resolveWeaponAffinities(null, -1)).toEqual({
            physical: 1,
            magical: 0,
          });
        });
      });
    });
  },
);
