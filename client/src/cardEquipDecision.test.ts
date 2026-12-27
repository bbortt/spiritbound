// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, expect, it } from 'vitest';
import { decideCardEquip } from './cardEquipDecision';
import { SwTraceables, verifies } from '../../src/clew/traceables/clew';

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
    });
  },
);
