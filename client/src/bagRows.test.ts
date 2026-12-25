// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, it, expect } from 'vitest';
import {
  BAG_COLUMNS,
  INVENTORY_CONFIG,
  decideExpand,
  hasRoomForOne,
  nextRowCost,
} from './bagRows';
import {
  decideExpand as serverDecideExpand,
  hasRoomForOne as serverHasRoomForOne,
  nextRowCost as serverNextRowCost,
} from '../../spacetimedb/src/rules/inventory';
import { verifies, SwTraceables } from '../../src/clew/traceables/clew';

verifies(
  SwTraceables.SW_068_A_BAG_ROW_COSTS_MARKS_AND_THE_PRICE_CLIMBS_WITH_EACH_ROW_BOUGHT,
  () => {
    describe('what the panel asks and what the reducer asks', () => {
      // Identity, not agreement: the panel re-exports the reducer's own rules
      // rather than carrying a copy of them. Pinned so that a future hand-synced
      // duplicate — the pattern this file deliberately stepped away from —
      // cannot be reintroduced without a failing test to argue with.
      it('are the same functions, not two copies of them', () => {
        expect(nextRowCost).toBe(serverNextRowCost);
        expect(decideExpand).toBe(serverDecideExpand);
        // Pinned too because GameScene's pickup guard calls it: the refusal the
        // player is shown has to be the one the reducer would give.
        expect(hasRoomForOne).toBe(serverHasRoomForOne);
      });
    });

    describe('the rendered grid matches the purchased row', () => {
      it('lays out as many columns as a row buys', () => {
        expect(BAG_COLUMNS).toBe(INVENTORY_CONFIG.slotsPerRow);
      });
    });
  },
);
