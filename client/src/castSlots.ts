// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import {
  concerns,
  realizes,
  SwTraceables,
  ConTraceables,
} from '../../src/clew/traceables/clew';
import { CAST_SHAPE_OF, SHAPE_GEOMETRY, type CastShape } from './castGeometry';
import { cardColor } from './castEffects';
import type {
  CardType,
  DamageSchool,
  EffectKind,
  ShapeType,
} from './generated/types';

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
  /** Finds the card's effect. */
  slug: string;
  name: string;
  shape: CastShape;
  range: number;
  /** π for `circle`, which has no angle test; only the telegraph reads it. */
  halfAngle: number;
  color: number;
  cooldownMs: number;
  mpCost: number;
  /** Which animation the caster plays. */
  school: DamageSchool['tag'];
  /**
   * Which door the cast goes through: a heal card names characters and goes to
   * `heal_characters`, everything else names enemies and goes to
   * `damage_enemy`. The server refuses a card at the wrong door, so this is
   * what keeps a correct client from asking.
   */
  heals: boolean;
}

/**
 * The subset of the subscribed rows the mapping reads. The tagged fields take
 * the generated union rather than `{ tag: string }`: a loose string is what let
 * a lower-case comparison typecheck against a PascalCase tag and silently match
 * nothing.
 */
export interface EquippedRow {
  characterId: bigint;
  cardInstanceId: bigint;
  slotType: CardType;
  slotIndex: number;
}
export interface CardDefRow {
  slug: string;
  name: string;
  baseShape: ShapeType;
  baseCooldown: number;
  mpCost: number;
  scalingSchool: DamageSchool;
  /** Unset on a row written before the column existed, which means damage. */
  effectKind?: EffectKind | null;
}

/**
 * One descriptor per occupied active slot of `characterId`, below the spirit's
 * active cap. A slot whose instance or definition has not arrived yields none,
 * so no placeholder cooldown is ever built — the caller rebuilds when the
 * missing row lands.
 */
export const buildCastDescriptors = realizes(
  SwTraceables.SW_063_ONE_CAST_CONTROLLER_PER_ACTIVE_HAND_SLOT_BUILT_FROM_THE_EQUIPPED_ROWS,
  concerns(
    ConTraceables.CON_050_CLIENT_CODE_COMPARES_ENUM_TAGS_IN_THE_CAPITALISATION_THE_GENERATED_BINDINGS_DELIVER,
    function buildCastDescriptors(
      characterId: bigint,
      activeCap: number,
      equipped: Iterable<EquippedRow>,
      instanceDefId: (cardInstanceId: bigint) => number | undefined,
      defs: (cardDefId: number) => CardDefRow | undefined,
    ): CastDescriptor[] {
      const out: CastDescriptor[] = [];
      for (const row of equipped) {
        if (row.characterId !== characterId || row.slotType.tag !== 'Active')
          continue;
        if (row.slotIndex >= activeCap || row.slotIndex >= SLOT_KEYS.length)
          continue;
        const defId = instanceDefId(row.cardInstanceId);
        const def = defId === undefined ? undefined : defs(defId);
        if (!def) continue;
        const shape = CAST_SHAPE_OF[def.baseShape.tag];
        const { range, halfAngle } = SHAPE_GEOMETRY[shape];
        out.push({
          slotIndex: row.slotIndex,
          key: SLOT_KEYS[row.slotIndex],
          slug: def.slug,
          name: def.name,
          shape,
          range,
          halfAngle: halfAngle ?? Math.PI,
          color: cardColor(def.slug),
          cooldownMs: def.baseCooldown * 1000,
          mpCost: def.mpCost,
          school: def.scalingSchool.tag,
          // Absent means damage, the way the column itself defaults, and the
          // tag is compared in the capitalisation the bindings deliver.
          heals: def.effectKind?.tag === 'Heal',
        });
      }
      return out.sort((a, b) => a.slotIndex - b.slotIndex);
    },
  ),
);
