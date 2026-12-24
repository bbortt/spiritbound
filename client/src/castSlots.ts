// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { realizes, SwTraceables } from '../../src/clew/traceables/clew';
import { SHAPE_GEOMETRY, type CastShape } from './castGeometry';

/** Phaser key names for active slots 0..9: the number row as it reads, 0 last. */
export const SLOT_KEYS = [
  'ONE',
  'TWO',
  'THREE',
  'FOUR',
  'FIVE',
  'SIX',
  'SEVEN',
  'EIGHT',
  'NINE',
  'ZERO',
] as const;

export interface CastDescriptor {
  slotIndex: number;
  key: string;
  name: string;
  shape: CastShape;
  range: number;
  /** π for `circle`, which has no angle test; only the telegraph reads it. */
  halfAngle: number;
  color: number;
  cooldownMs: number;
  mpCost: number;
}

/** The subset of the subscribed rows the mapping reads. */
export interface EquippedRow {
  characterId: bigint;
  cardInstanceId: bigint;
  slotType: { tag: string };
  slotIndex: number;
}
export interface CardDefRow {
  name: string;
  baseShape: { tag: string };
  baseCooldown: number;
  mpCost: number;
}

/**
 * One descriptor per occupied active slot of `characterId`, below the spirit's
 * active cap. A slot whose instance or definition has not arrived yields none,
 * so no placeholder cooldown is ever built — the caller rebuilds when the
 * missing row lands.
 */
export const buildCastDescriptors = realizes(
  SwTraceables.SW_063_ONE_CAST_CONTROLLER_PER_ACTIVE_HAND_SLOT_BUILT_FROM_THE_EQUIPPED_ROWS,
  function buildCastDescriptors(
    characterId: bigint,
    activeCap: number,
    equipped: Iterable<EquippedRow>,
    instanceDefId: (cardInstanceId: bigint) => number | undefined,
    defs: (cardDefId: number) => CardDefRow | undefined,
  ): CastDescriptor[] {
    const out: CastDescriptor[] = [];
    for (const row of equipped) {
      if (row.characterId !== characterId || row.slotType.tag !== 'active')
        continue;
      if (row.slotIndex >= activeCap || row.slotIndex >= SLOT_KEYS.length)
        continue;
      const defId = instanceDefId(row.cardInstanceId);
      const def = defId === undefined ? undefined : defs(defId);
      if (!def) continue;
      const { range, halfAngle, color } =
        SHAPE_GEOMETRY[def.baseShape.tag as CastShape];
      out.push({
        slotIndex: row.slotIndex,
        key: SLOT_KEYS[row.slotIndex],
        name: def.name,
        shape: def.baseShape.tag as CastShape,
        range,
        halfAngle: halfAngle ?? Math.PI,
        color,
        cooldownMs: def.baseCooldown * 1000,
        mpCost: def.mpCost,
      });
    }
    return out.sort((a, b) => a.slotIndex - b.slotIndex);
  },
);
