// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * rules/weaponAffinity.ts — how much of each school's attack stat a weapon
 * carries. Pure functions: no SpacetimeDB imports, no side effects. The
 * bare-handed figure comes in as a parameter (from content/config.json via the
 * reducer module) so a test can fix it.
 */

import { realizes, SwTraceables } from '../../../src/clew/traceables/clew';

export interface Affinities {
  physical: number;
  magical: number;
}

/**
 * What the caller knows about the equipped main-hand, as far as scaling goes.
 * Both affinities are required of a `main_hand` item by content validation, so
 * there is no derive-from-school path here: what a weapon scales is what the
 * weapon says, and reading it takes no inference.
 */
export interface WeaponAffinityRow {
  physicalAffinity: number;
  magicAffinity: number;
}

/**
 * The share of each school's attack stat an equipped weapon lets through.
 *
 * An equipped weapon answers for itself: every `main_hand` item declares both
 * numbers, so nothing is derived from `weaponSchool` and no default stands in
 * for an item that stayed quiet. What a weapon scales is readable in
 * `equipment.json` next to what it hits for.
 *
 * Bare-handed is the one case with nowhere to read from: full physical, because
 * fists are physical and nothing is being held badly, and
 * `bareHandedMagicAffinity` for magic. Deliberately not 1.0 — an unarmed 1.0
 * would scale spells better than every traditional weapon, making empty hands
 * the caster's best main-hand.
 *
 * A weapon is still free to declare its way below that: a `magicAffinity: 0`
 * blade is worse for spells than an empty hand, because a weapon saying it
 * carries none of a school is a deliberate authoring choice rather than the
 * accident the unarmed figure exists to avoid.
 */
export const resolveWeaponAffinities = realizes(
  SwTraceables.SW_069_A_WEAPON_SCALES_EACH_SCHOOL_BY_ITS_OWN_AFFINITY_NOT_BY_A_SCHOOL_MATCH,
  function resolveWeaponAffinities(
    weapon: WeaponAffinityRow | null | undefined,
    bareHandedMagicAffinity: number,
  ): Affinities {
    if (!weapon)
      return { physical: 1, magical: Math.max(0, bareHandedMagicAffinity) };

    return {
      physical: Math.max(0, weapon.physicalAffinity),
      magical: Math.max(0, weapon.magicAffinity),
    };
  },
);
