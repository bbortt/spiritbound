// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, it, expect } from 'vitest';
import {
  BAG_COLUMNS,
  INVENTORY_CONFIG,
  decideExpand as clientDecideExpand,
  hasRoomForOne as clientHasRoomForOne,
  maxSlots,
  nextRowCost as clientNextRowCost,
} from './bagRows';
import {
  decideExpand as serverDecideExpand,
  hasRoomForOne as serverHasRoomForOne,
  nextRowCost as serverNextRowCost,
} from '../../spacetimedb/src/rules/inventory';
import {
  verifies,
  ConTraceables,
  SwTraceables,
} from '../../src/clew/traceables/clew';

verifies(
  SwTraceables.SW_068_A_BAG_ROW_COSTS_MARKS_AND_THE_PRICE_CLIMBS_WITH_EACH_ROW_BOUGHT,
  () => {
    describe('the client bag-row duplicate agrees with the server', () => {
      // One past the ceiling as well, because an operator lowering maxRows can
      // leave a live character above it and both copies must refuse there.
      const slotCounts = Array.from(
        {
          length: maxSlots(INVENTORY_CONFIG) + INVENTORY_CONFIG.slotsPerRow + 1,
        },
        (_, slots) => slots,
      );

      it('prices every reachable bag size identically', () => {
        for (const slots of slotCounts) {
          expect(clientNextRowCost(slots, INVENTORY_CONFIG)).toBe(
            serverNextRowCost(slots, INVENTORY_CONFIG),
          );
        }
      });

      it('decides identically on both sides of every price', () => {
        for (const slots of slotCounts) {
          const cost = BigInt(clientNextRowCost(slots, INVENTORY_CONFIG));
          for (const marks of [0n, cost - 1n, cost, cost + 1n]) {
            if (marks < 0n) continue;
            expect(clientDecideExpand(slots, marks, INVENTORY_CONFIG)).toEqual(
              serverDecideExpand(slots, marks, INVENTORY_CONFIG),
            );
          }
        }
      });
    });

    describe('the rendered grid matches the purchased row', () => {
      it('lays out as many columns as a row buys', () => {
        expect(BAG_COLUMNS).toBe(INVENTORY_CONFIG.slotsPerRow);
      });
    });
  },
);

verifies(
  ConTraceables.CON_044_A_PICKUP_INTO_A_FULL_BAG_IS_REFUSED_NOT_DROPPED,
  () => {
    describe('the client room check agrees with the server', () => {
      // Past capacity as well: unequipping into a full bag is allowed to take it
      // over, and both sides must keep refusing there rather than wrap.
      it('answers identically at and around every capacity', () => {
        for (
          let capacity = 0;
          capacity <= maxSlots(INVENTORY_CONFIG);
          capacity++
        )
          for (let carried = 0; carried <= capacity + 2; carried++)
            expect(clientHasRoomForOne(carried, capacity)).toBe(
              serverHasRoomForOne(carried, capacity),
            );
      });
    });
  },
);
