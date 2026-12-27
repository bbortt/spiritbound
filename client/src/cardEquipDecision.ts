// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { canSpiritHandle, computeHandSlots, type Rarity } from './handSlots';
import type { EquippedCard } from './db';
import { SwTraceables, realizes } from '../../src/clew/traceables/clew';

export type CardEquipDecision =
  | { kind: 'equip'; slotIndex: number }
  | {
      kind: 'blocked';
      /** The character level the card needs, when that is in the way. */
      requiredLevel: number | null;
      beyondCeiling: boolean;
    };

/**
 * The slot indices `type` already has a card in. Other players' equipped rows
 * arrive on the same subscription and have no instance of ours behind them, so
 * they are not slots this character can see, let alone fill.
 */
export const takenSlots = realizes(
  SwTraceables.SW_081_EQUIPPING_A_CARD_FILLS_THE_LOWEST_EMPTY_HAND_SLOT,
  function takenSlots(
    equipped: Iterable<EquippedCard>,
    type: string,
    owns: (cardInstanceId: bigint) => boolean,
  ): Set<number> {
    const taken = new Set<number>();
    for (const eq of equipped)
      if (eq.slotType.tag === type && owns(eq.cardInstanceId))
        taken.add(eq.slotIndex);
    return taken;
  },
);

/** What equipping a card that is not in the Hand would do. */
export const decideCardEquip = realizes(
  [
    SwTraceables.SW_080_A_CARD_ABOVE_THE_CHARACTERS_LEVEL_RENDERS_LOCKED_AND_NAMES_THE_LEVEL,
    SwTraceables.SW_081_EQUIPPING_A_CARD_FILLS_THE_LOWEST_EMPTY_HAND_SLOT,
  ] as const,
  function decideCardEquip(
    card: { type: 'active' | 'passive'; rarity: Rarity; minLevel: number },
    characterLevel: number,
    spiritLevel: number,
    /** Occupied slot indices of the card's own type. */
    taken: ReadonlySet<number>,
  ): CardEquipDecision {
    const requiredLevel = card.minLevel > characterLevel ? card.minLevel : null;
    const beyondCeiling = !canSpiritHandle(spiritLevel, card.rarity);

    let slotIndex = 0;
    while (taken.has(slotIndex)) slotIndex++;
    const handFull = slotIndex >= computeHandSlots(spiritLevel)[card.type];

    return requiredLevel !== null || beyondCeiling || handFull
      ? { kind: 'blocked', requiredLevel, beyondCeiling }
      : { kind: 'equip', slotIndex };
  },
);
