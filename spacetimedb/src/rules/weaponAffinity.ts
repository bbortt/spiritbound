// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * rules/weaponAffinity.ts — how much of each school's attack stat a weapon
 * carries. Pure functions: no SpacetimeDB imports, no side effects. The
 * off-school default comes in as a parameter (from content/config.json via the
 * reducer module) so a test can fix it.
 */

import { realizes, SwTraceables } from '../../../src/clew/traceables/clew';
import type { DamageSchool } from '../types';

export interface Affinities {
  physical: number;
  magical: number;
}

/** What the caller knows about the equipped main-hand, as far as scaling goes. */
export interface WeaponAffinityRow {
  /** The weapon's own school. Absent means bare-handed. */
  school?: DamageSchool;
  /** An explicit override, for a weapon that is not simply of one school. */
  physicalAffinity?: number;
  magicAffinity?: number;
}

/**
 * The share of each school's attack stat an equipped weapon lets through.
 *
 * Three cases, in order:
 *
 * - **An explicit pair.** A weapon may declare either or both, and declaring
 *   one does not forfeit the other — a sword that names only
 *   `magicAffinity: 0.6` keeps the 1.0 physical its school gives it. This is
 *   the case the whole parameter exists for: a weapon that is good at a school
 *   it is not made of, which a single school enum cannot say.
 * - **A school.** 1.0 for its own, `offSchoolDefault` for the other. No
 *   shipped weapon has to say anything for this to hold.
 * - **Bare-handed.** Full physical — fists are physical and nothing is being
 *   held badly — and the off-school default for magic. Deliberately not 1.0:
 *   an unarmed 1.0 would scale spells better than every weapon that derives its
 *   pair from a school, making bare hands the caster's best main-hand.
 *
 * That last point holds against the derived case only. A weapon is free to
 * declare an affinity below the default — a `magicAffinity: 0` blade is worse
 * for spells than an empty hand — because a weapon saying it carries none of a
 * school is a deliberate authoring choice, not the accident the unarmed default
 * is there to avoid.
 */
export const resolveWeaponAffinities = realizes(
  SwTraceables.SW_069_A_WEAPON_SCALES_EACH_SCHOOL_BY_ITS_OWN_AFFINITY_NOT_BY_A_SCHOOL_MATCH,
  function resolveWeaponAffinities(
    weapon: WeaponAffinityRow | null | undefined,
    offSchoolDefault: number,
  ): Affinities {
    const off = Math.max(0, offSchoolDefault);
    if (!weapon) return { physical: 1, magical: off };

    const bySchool: Affinities =
      weapon.school === 'magical'
        ? { physical: off, magical: 1 }
        : { physical: 1, magical: off };

    return {
      physical: weapon.physicalAffinity ?? bySchool.physical,
      magical: weapon.magicAffinity ?? bySchool.magical,
    };
  },
);
