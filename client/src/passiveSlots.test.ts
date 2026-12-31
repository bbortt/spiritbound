// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, it, expect } from 'vitest';
import { equippedPassives } from './passiveSlots';
import type { EquippedRow } from './castSlots';
import { SwTraceables, verifies } from '../../src/clew/traceables/clew';

const ME = 1n;
const row = (
  slotIndex: number,
  cardInstanceId: bigint,
  tag: 'Active' | 'Passive' = 'Passive',
  characterId = ME,
): EquippedRow => ({
  characterId,
  cardInstanceId,
  slotType: { tag },
  slotIndex,
});

verifies(
  SwTraceables.SW_092_THE_HUD_AND_THE_CHARACTER_SHEET_NAME_THE_EQUIPPED_PASSIVE_CARDS,
  () => {
    describe('equippedPassives', () => {
      const instances = new Map([
        [10n, 1],
        [11n, 2],
      ]);
      const defs = new Map([
        [1, 'Spirit Ward'],
        [2, 'Lantern Ward'],
      ]);
      const of = (...rows: EquippedRow[]) =>
        equippedPassives(
          ME,
          rows,
          (id) => instances.get(id),
          (id) => defs.get(id),
        );

      it('maps passive rows to their slots, in slot order', () => {
        expect(of(row(3, 11n), row(0, 10n))).toEqual([
          { slotIndex: 0, def: 'Spirit Ward' },
          { slotIndex: 3, def: 'Lantern Ward' },
        ]);
      });

      it('leaves out active cards, other characters and missing instances', () => {
        expect(
          of(row(0, 10n, 'Active'), row(0, 10n, 'Passive', 2n), row(1, 99n)),
        ).toEqual([]);
      });
    });
  },
);
