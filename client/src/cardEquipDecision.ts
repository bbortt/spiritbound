// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { canSpiritHandle, computeHandSlots, type Rarity } from './handSlots';
import { SwTraceables, realizes } from '../../src/clew/traceables/clew';

export type CardEquipDecision =
  | { kind: 'equip'; slotIndex: number }
  | {
      kind: 'blocked';
      /** The character level the card needs, when that is in the way. */
      requiredLevel: number | null;
      beyondCeiling: boolean;
    };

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
