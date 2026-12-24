// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { realizes, SwTraceables } from '../../src/clew/traceables/clew';
import { CAST_SHAPE_OF, SHAPE_GEOMETRY, type CastShape } from './castGeometry';
import type { EquipSlot, ShapeType } from './generated/types';

/** Bare-handed reach and shape, mirroring what the server falls back to. */
export const BARE_HANDED_SHAPE: CastShape = 'cone';
export const BARE_HANDED_RANGE = 150;

/** What the basic attack tests and telegraphs. `halfAngle` is π for `circle`. */
export interface BasicAttackGeometry {
  shape: CastShape;
  range: number;
  halfAngle: number;
}

/**
 * The subset of an `item_definition` row the basic attack reads. The tag types
 * come from the generated bindings rather than `{ tag: string }`, so a
 * lower-case comparison cannot quietly typecheck against the PascalCase tag
 * that actually arrives.
 */
export interface WeaponDefRow {
  geometryShape?: ShapeType;
  geometryRange?: number;
}

/** The subset of an `equipped_item` row the main-hand lookup reads. */
export interface EquippedItemRow {
  characterId: bigint;
  itemInstanceId: bigint;
  slot: EquipSlot;
}

/**
 * The definition of `characterId`'s equipped main-hand weapon, or undefined when
 * the slot is empty or the instance/definition row has not arrived yet.
 */
export function findMainHandDef<D>(
  characterId: bigint,
  equipped: Iterable<EquippedItemRow>,
  instanceDefId: (itemInstanceId: bigint) => bigint | undefined,
  defs: (itemDefId: bigint) => D | undefined,
): D | undefined {
  for (const row of equipped) {
    if (row.characterId !== characterId || row.slot.tag !== 'MainHand')
      continue;
    const defId = instanceDefId(row.itemInstanceId);
    return defId === undefined ? undefined : defs(defId);
  }
  return undefined;
}

/**
 * The basic attack's shape, reach and angle. The weapon supplies shape and
 * reach; the angle comes from the shape table, because a bare swing has no card
 * to define the area. `geometryWidth` is deliberately not read. Bare-handed
 * falls back to the bare-handed cone; a weapon that names a shape always has
 * one in the table, because content validation gates `geometryShape` on the
 * same four variants the enum declares.
 */
export const basicAttackGeometry = realizes(
  SwTraceables.SW_008_BARE_WEAPON_SWING_SUBSTITUTES_WEAPON_STATS_FOR_A_CARD,
  function basicAttackGeometry(weapon?: WeaponDefRow): BasicAttackGeometry {
    const shape: CastShape = weapon?.geometryShape
      ? CAST_SHAPE_OF[weapon.geometryShape.tag]
      : BARE_HANDED_SHAPE;
    return {
      shape,
      range: weapon?.geometryRange ?? BARE_HANDED_RANGE,
      halfAngle: SHAPE_GEOMETRY[shape].halfAngle ?? Math.PI,
    };
  },
);
