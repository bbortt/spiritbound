// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, it, expect } from 'vitest';
import {
  decideExpand,
  hasRoomForOne,
  maxSlots,
  nextRowCost,
  startingSlots,
  type InventoryTuning,
} from './inventory';
import {
  verifies,
  SwTraceables,
  ConTraceables,
} from '../../../src/clew/traceables/clew';

/** Deliberately not the shipped numbers — the rules must not depend on them. */
const TUNING: InventoryTuning = {
  startRows: 2,
  slotsPerRow: 4,
  maxRows: 5,
  rowCostMarks: 10,
};

verifies(
  SwTraceables.SW_068_A_BAG_ROW_COSTS_MARKS_AND_THE_PRICE_CLIMBS_WITH_EACH_ROW_BOUGHT,
  () => {
    describe('bag size', () => {
      it('opens at startRows and ceilings at maxRows, both in slots', () => {
        expect(startingSlots(TUNING)).toBe(8);
        expect(maxSlots(TUNING)).toBe(20);
      });
    });

    describe('nextRowCost', () => {
      it('is the base for the first row bought', () => {
        expect(nextRowCost(startingSlots(TUNING), TUNING)).toBe(10);
      });

      it('climbs by the base for every row already bought', () => {
        expect(nextRowCost(12, TUNING)).toBe(20);
        expect(nextRowCost(16, TUNING)).toBe(30);
      });

      it('totals more than a flat price over the whole bag', () => {
        let slots = startingSlots(TUNING);
        let spent = 0;
        while (slots < maxSlots(TUNING)) {
          spent += nextRowCost(slots, TUNING);
          slots += TUNING.slotsPerRow;
        }
        // 10 + 20 + 30 for the three rows between 2 and 5.
        expect(spent).toBe(60);
      });

      // A bag below the starting size cannot be bought down to, but an operator
      // raising startRows mid-deployment leaves existing characters there, and
      // a negative row count would price the next row at zero or less.
      it('never prices a row below the base, however small the bag', () => {
        expect(nextRowCost(0, TUNING)).toBe(10);
        expect(nextRowCost(4, TUNING)).toBe(10);
      });
    });

    describe('decideExpand', () => {
      it('expands, naming the cost and the widened size', () => {
        expect(decideExpand(8, 10n, TUNING)).toEqual({
          kind: 'expand',
          cost: 10,
          slots: 12,
        });
      });

      it('refuses one mark short, and still names the price', () => {
        expect(decideExpand(8, 9n, TUNING)).toEqual({
          kind: 'tooPoor',
          cost: 10,
        });
      });

      it('refuses at the ceiling, however rich the character', () => {
        expect(decideExpand(20, 10_000n, TUNING)).toEqual({ kind: 'atMax' });
      });

      // The ceiling is a floor comparison, not an equality: a bag already past
      // it (an operator lowering maxRows under a live character) must not be
      // sold another row.
      it('refuses past the ceiling too', () => {
        expect(decideExpand(24, 10_000n, TUNING)).toEqual({ kind: 'atMax' });
      });

      it('spends every mark a character has when the price is exact', () => {
        const decision = decideExpand(8, 10n, TUNING);
        expect(decision.kind).toBe('expand');
        if (decision.kind !== 'expand') return;
        expect(10n - BigInt(decision.cost)).toBe(0n);
      });
    });
  },
);

verifies(
  ConTraceables.CON_044_A_PICKUP_INTO_A_FULL_BAG_IS_REFUSED_NOT_DROPPED,
  () => {
    describe('hasRoomForOne', () => {
      it('has room below capacity and none at or past it', () => {
        expect(hasRoomForOne(7, 8)).toBe(true);
        expect(hasRoomForOne(8, 8)).toBe(false);
        expect(hasRoomForOne(9, 8)).toBe(false);
      });

      it('has no room at all in a bag of no slots', () => {
        expect(hasRoomForOne(0, 0)).toBe(false);
      });
    });
  },
);
