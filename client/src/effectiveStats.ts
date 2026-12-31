// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import type { StatBlock } from './db';
import {
  ArchTraceables,
  SwTraceables,
  concerns,
  realizes,
} from '../../src/clew/traceables/clew';

/**
 * Mirrors spacetimedb/src/rules/stats.ts#computeRaceBase(0) exactly. The server
 * never transmits a computed effectiveStats value (it's derived fresh in
 * reducers and never stored — see index.ts's own "derived values ... are
 * computed in rules/ and never stored" rule), so any client-side display of
 * total stats has to redo the same pure math. Keep this in sync by hand if
 * rules/stats.ts changes.
 */
export const RACE_BASE: StatBlock = {
  power: 10,
  knowledge: 10,
  health: 12,
  will: 10,
  agility: 10,
  precision: 10,
  maxHp: 100,
  hpRegen: 0.5,
  maxMp: 60,
  mpRegen: 0.3,
  moveSpeed: 1.0,
  weaponDamage: 0,
  physicalAttack: 0,
  magicAttack: 0,
  attackSpeed: 1.0,
  castingSpeed: 1.0,
  physicalCrit: 0,
  magicCrit: 0,
  accuracy: 0,
  magicAccuracy: 0,
  healingBoost: 1.0,
  threatModifier: 1.0,
  physicalDef: 0,
  magicDef: 0,
  evasion: 0,
  parry: 0,
  block: 0,
  magicResist: 0,
};

/**
 * Mirrors rules/stats.ts#computeEffectiveStats — race base + additive
 * gear and wards.
 * The server-side function is the canonical implementation; this is a
 * display-only duplicate, cross-checked against the server in
 * effectiveStats.test.ts.
 */
export const computeEffectiveStats = realizes(
  ArchTraceables.ARCH_002_CLIENT_EFFECTIVE_STATS_IS_A_HAND_SYNCED_DUPLICATE,
  concerns(
    SwTraceables.SW_004_EFFECTIVE_STATS_STACK_RACE_BASE_WITH_GEAR_ADDITIVELY,
    function computeEffectiveStats(
      sources: { statModifiers: StatBlock }[],
    ): StatBlock {
      const total = { ...RACE_BASE };
      for (const def of sources) {
        for (const key of Object.keys(total) as (keyof StatBlock)[]) {
          (total as any)[key] += def.statModifiers[key];
        }
      }
      return total;
    },
  ),
);

/**
 * Mirrors rules/stats.ts#wardSources — the held passives that add stats.
 * Hand-synced for the same reason as the sum above: the client computes its
 * own display copy rather than importing the server's rules module.
 *
 * Loose on purpose: an unset option column reads back as `null` as well as
 * `undefined`, and a `null` left in the list is read field by field below.
 */
export const wardSources = realizes(
  ArchTraceables.ARCH_002_CLIENT_EFFECTIVE_STATS_IS_A_HAND_SYNCED_DUPLICATE,
  concerns(
    SwTraceables.SW_091_AN_EQUIPPED_WARD_IS_THE_THIRD_ADDITIVE_SOURCE_OF_EFFECTIVE_STATS,
    function wardSources<T extends { statModifiers?: StatBlock | null }>(
      passives: T[],
    ): (T & { statModifiers: StatBlock })[] {
      return passives.filter(
        (p): p is T & { statModifiers: StatBlock } => p.statModifiers != null,
      );
    },
  ),
);
