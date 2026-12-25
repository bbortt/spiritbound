// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, it, expect } from 'vitest';
import { resolveWeaponAffinities } from './weaponAffinity';
import { verifies, SwTraceables } from '../../../src/clew/traceables/clew';

/** Deliberately not the shipped 0.15 — the rule must not depend on it. */
const OFF = 0.2;

verifies(
  SwTraceables.SW_069_A_WEAPON_SCALES_EACH_SCHOOL_BY_ITS_OWN_AFFINITY_NOT_BY_A_SCHOOL_MATCH,
  () => {
    describe('resolveWeaponAffinities', () => {
      it('gives a physical weapon its own school and a fraction of the other', () => {
        expect(resolveWeaponAffinities({ school: 'physical' }, OFF)).toEqual({
          physical: 1,
          magical: OFF,
        });
      });

      it('gives a magical weapon the mirror of that', () => {
        expect(resolveWeaponAffinities({ school: 'magical' }, OFF)).toEqual({
          physical: OFF,
          magical: 1,
        });
      });

      // The case the whole parameter exists for: a sword that favours magic,
      // which one school enum per item cannot say.
      it('lets a weapon override one school and keep the other from its own', () => {
        expect(
          resolveWeaponAffinities(
            { school: 'physical', magicAffinity: 0.6 },
            OFF,
          ),
        ).toEqual({ physical: 1, magical: 0.6 });
      });

      it('lets a weapon override both', () => {
        expect(
          resolveWeaponAffinities(
            { school: 'physical', physicalAffinity: 0.8, magicAffinity: 0.6 },
            OFF,
          ),
        ).toEqual({ physical: 0.8, magical: 0.6 });
      });

      // Zero is a declaration, not an absence: a weapon that carries none of a
      // school must not fall back to the default and quietly carry some.
      it('keeps a declared zero rather than treating it as unset', () => {
        expect(
          resolveWeaponAffinities(
            { school: 'magical', physicalAffinity: 0 },
            OFF,
          ),
        ).toEqual({ physical: 0, magical: 1 });
      });

      describe('bare-handed', () => {
        it('scales physical fully and magic by the default', () => {
          for (const empty of [null, undefined])
            expect(resolveWeaponAffinities(empty, OFF)).toEqual({
              physical: 1,
              magical: OFF,
            });
        });

        // An unarmed 1.0 would make bare hands the caster's best main-hand,
        // beating every weapon that derives its pair from a school. Holds
        // against the derived case only: a weapon may declare its way below the
        // default, which is a choice rather than the accident this avoids.
        it('never scales magic better than a school-derived weapon does', () => {
          const bare = resolveWeaponAffinities(null, OFF);
          const dagger = resolveWeaponAffinities({ school: 'physical' }, OFF);
          const staff = resolveWeaponAffinities({ school: 'magical' }, OFF);
          expect(bare.magical).toBeLessThanOrEqual(dagger.magical);
          expect(bare.magical).toBeLessThanOrEqual(staff.magical);
        });

        it('is beaten by a weapon that declares it carries no magic at all', () => {
          const bare = resolveWeaponAffinities(null, OFF);
          const suppressing = resolveWeaponAffinities(
            { school: 'physical', magicAffinity: 0 },
            OFF,
          );
          expect(suppressing.magical).toBeLessThan(bare.magical);
        });
      });

      it('clamps a negative default to zero rather than paying the attacker', () => {
        expect(resolveWeaponAffinities({ school: 'physical' }, -1)).toEqual({
          physical: 1,
          magical: 0,
        });
      });
    });
  },
);
