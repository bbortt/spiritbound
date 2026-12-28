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
      /** Another copy of this card already fills a slot. */
      alreadyInHand: boolean;
    };

/**
 * The slot indices `type` already has a card in. Other players' equipped rows
 * arrive on the same subscription and have no instance of ours behind them, so
 * they are not slots this character can see, let alone fill.
 */
export const heldDefinitions = realizes(
  SwTraceables.SW_028_EQUIP_CARD_ENFORCES_LEVEL_GATE_AND_HAND_SLOT_CAP_REPLACING_ONLY_THE_EXACT_SLOT,
  /**
   * The card definitions this character already holds in `type`'s slots. The
   * server rejects a definition already in the hand, so the panel must not
   * offer it: otherwise the Equip button stays live and the click is a silent
   * no-op, because a failed reducer only ever reaches `console.error`.
   *
   * Scoped like `takenSlots` — rows belonging to other players arrive on the
   * same subscription, and an instance we do not own is not ours to count.
   */
  function heldDefinitions(
    equipped: Iterable<EquippedCard>,
    type: string,
    definitionOf: (cardInstanceId: bigint) => number | undefined,
  ): Set<number> {
    const held = new Set<number>();
    for (const eq of equipped) {
      if (eq.slotType.tag !== type) continue;
      const defId = definitionOf(eq.cardInstanceId);
      if (defId !== undefined) held.add(defId);
    }
    return held;
  },
);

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
    card: {
      type: 'active' | 'passive';
      rarity: Rarity;
      minLevel: number;
      /** The card's own definition id, to compare against `held`. */
      defId?: number;
    },
    characterLevel: number,
    spiritLevel: number,
    /** Occupied slot indices of the card's own type. */
    taken: ReadonlySet<number>,
    /** Definitions already in the hand, from `heldDefinitions`. */
    held: ReadonlySet<number> = new Set(),
  ): CardEquipDecision {
    const requiredLevel = card.minLevel > characterLevel ? card.minLevel : null;
    const beyondCeiling = !canSpiritHandle(spiritLevel, card.rarity);
    const alreadyInHand = card.defId !== undefined && held.has(card.defId);

    let slotIndex = 0;
    while (taken.has(slotIndex)) slotIndex++;
    const handFull = slotIndex >= computeHandSlots(spiritLevel)[card.type];

    return requiredLevel !== null || beyondCeiling || handFull || alreadyInHand
      ? { kind: 'blocked', requiredLevel, beyondCeiling, alreadyInHand }
      : { kind: 'equip', slotIndex };
  },
);
