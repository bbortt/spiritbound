// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, expect, it } from 'vitest';
import {
  decideCardEquip,
  takenSlots,
  heldDefinitions,
} from './cardEquipDecision';
import type { EquippedCard } from './db';
import { SwTraceables, verifies } from '../../src/clew/traceables/clew';

const equipped = (
  cardInstanceId: bigint,
  tag: 'Active' | 'Passive',
  slotIndex: number,
): EquippedCard => ({
  equippedCardId: cardInstanceId,
  characterId: 7n,
  cardInstanceId,
  slotType: { tag },
  slotIndex,
});

const lanternWard = {
  type: 'passive',
  rarity: 'common',
  minLevel: 4,
} as const;
const strike = { type: 'active', rarity: 'common', minLevel: 1 } as const;
const taken = (...slots: number[]) => new Set(slots);

verifies(
  SwTraceables.SW_080_A_CARD_ABOVE_THE_CHARACTERS_LEVEL_RENDERS_LOCKED_AND_NAMES_THE_LEVEL,
  () => {
    describe('decideCardEquip: level', () => {
      it('refuses one level below, naming the level, with the slot open', () => {
        expect(decideCardEquip(lanternWard, 3, 1, taken())).toEqual({
          kind: 'blocked',
          requiredLevel: 4,
          beyondCeiling: false,
          alreadyInHand: false,
        });
      });

      it('offers the card at exactly its level', () => {
        expect(decideCardEquip(lanternWard, 4, 1, taken())).toEqual({
          kind: 'equip',
          slotIndex: 0,
        });
      });

      it('gives both reasons when the spirit is too weak as well', () => {
        const card = { ...lanternWard, rarity: 'rare' } as const;
        expect(decideCardEquip(card, 3, 1, taken())).toEqual({
          kind: 'blocked',
          requiredLevel: 4,
          beyondCeiling: true,
          alreadyInHand: false,
        });
      });
    });
  },
);

verifies(
  SwTraceables.SW_081_EQUIPPING_A_CARD_FILLS_THE_LOWEST_EMPTY_HAND_SLOT,
  () => {
    describe('decideCardEquip: slot', () => {
      // Spirit level 5 unlocks three active slots and one passive slot.
      it.each([
        ['an empty Hand', taken(), 0],
        ['slots 0 and 1 taken', taken(0, 1), 2],
        ['only slot 1 taken', taken(1), 0],
      ])('fills the lowest empty slot: %s', (_name, slots, slotIndex) => {
        expect(decideCardEquip(strike, 10, 5, slots)).toEqual({
          kind: 'equip',
          slotIndex,
        });
      });

      it('refuses when every unlocked slot is taken', () => {
        expect(decideCardEquip(strike, 10, 5, taken(0, 1, 2)).kind).toBe(
          'blocked',
        );
      });

      it("counts the unlocked slots of the card's own type", () => {
        expect(decideCardEquip(lanternWard, 10, 5, taken(0)).kind).toBe(
          'blocked',
        );
        expect(decideCardEquip(strike, 10, 5, taken(0)).kind).toBe('equip');
      });

      it("ignores another player's equipped rows", () => {
        // Foreign row in slot 0, ours in slot 1: counting the foreign one
        // would send the next card to slot 2 instead of closing the hole.
        const own = equipped(1n, 'Active', 1);
        const foreign = equipped(2n, 'Active', 0);
        const slots = takenSlots(
          [foreign, own],
          'Active',
          (cardInstanceId) => cardInstanceId === own.cardInstanceId,
        );
        expect(decideCardEquip(strike, 10, 5, slots)).toEqual({
          kind: 'equip',
          slotIndex: 0,
        });
      });
    });
  },
);

verifies(
  SwTraceables.SW_028_EQUIP_CARD_ENFORCES_LEVEL_GATE_AND_HAND_SLOT_CAP_REPLACING_ONLY_THE_EXACT_SLOT,
  () => {
    describe('a definition already in the hand blocks a second copy', () => {
      const emberStrike = {
        type: 'active' as const,
        rarity: 'common' as const,
        minLevel: 1,
        defId: 1,
      };

      it('blocks a card whose definition is already held', () => {
        const d = decideCardEquip(
          emberStrike,
          10,
          10,
          new Set([0]),
          new Set([1]),
        );
        expect(d).toEqual({
          kind: 'blocked',
          requiredLevel: null,
          beyondCeiling: false,
          alreadyInHand: true,
        });
      });

      it('allows a different definition into a free slot', () => {
        const d = decideCardEquip(
          { ...emberStrike, defId: 2 },
          10,
          10,
          new Set([0]),
          new Set([1]),
        );
        expect(d).toEqual({ kind: 'equip', slotIndex: 1 });
      });

      it('treats an absent defId as not a duplicate, never as one', () => {
        // The field is optional, so a caller that does not pass it must keep
        // the old behaviour rather than silently block every card.
        const { defId: _omitted, ...noId } = emberStrike;
        const d = decideCardEquip(noId, 10, 10, new Set(), new Set([1]));
        expect(d).toEqual({ kind: 'equip', slotIndex: 0 });
      });

      it('collects held definitions only for the asked-for slot type and owned instances', () => {
        const rows = [
          equipped(10n, 'Active', 0),
          equipped(11n, 'Passive', 0),
          equipped(12n, 'Active', 1),
        ];
        const defs = new Map<bigint, number>([
          [10n, 1],
          [11n, 2],
          // 12n is another player's row: no definition of ours behind it.
        ]);
        const held = heldDefinitions(rows, 'Active', (id) => defs.get(id));
        expect([...held]).toEqual([1]);
      });
    });
  },
);
