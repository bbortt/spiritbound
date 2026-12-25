// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import {
  realizes,
  SwTraceables,
  ConTraceables,
} from '../../src/clew/traceables/clew';

/**
 * bagRows.ts — client duplicate of the server's bag-size rules.
 *
 * Duplicated from spacetimedb/src/rules/inventory.ts, together with the
 * `inventory` block of content/config.json, because the panel has to price the
 * expand button and grey it out before the call is made — a button that reads
 * "Add a row" and then errors "you need 25, you have 12" is worse than one that
 * said so. Same hand-synced-duplicate decision as xpReward.ts, levelCurve.ts
 * and handSlots.ts; bagRows.test.ts asserts the two copies still agree.
 */

export interface InventoryTuning {
  startRows: number;
  slotsPerRow: number;
  maxRows: number;
  rowCostMarks: number;
}

/** Mirrors content/config.json → inventory. Re-copy when an operator retunes it. */
export const INVENTORY_CONFIG: InventoryTuning = {
  startRows: 2,
  slotsPerRow: 5,
  maxRows: 6,
  rowCostMarks: 25,
};

/**
 * How many columns the bag grid is laid out in. Shares `slotsPerRow`'s value so
 * that one purchased row is one rendered row; `content/config.test.ts` asserts
 * they have not drifted apart.
 */
export const BAG_COLUMNS = INVENTORY_CONFIG.slotsPerRow;

export function startingSlots(tuning: InventoryTuning): number {
  return tuning.startRows * tuning.slotsPerRow;
}

export function maxSlots(tuning: InventoryTuning): number {
  return tuning.maxRows * tuning.slotsPerRow;
}

export const nextRowCost = realizes(
  SwTraceables.SW_068_A_BAG_ROW_COSTS_MARKS_AND_THE_PRICE_CLIMBS_WITH_EACH_ROW_BOUGHT,
  function nextRowCost(currentSlots: number, tuning: InventoryTuning): number {
    const rowsBought = Math.max(
      0,
      Math.floor(currentSlots / tuning.slotsPerRow) - tuning.startRows,
    );
    return tuning.rowCostMarks * (rowsBought + 1);
  },
);

/**
 * The same question `pickupItem` asks before it accepts a drop.
 *
 * Asked here too because a rejected reducer call is invisible: `callReducer`
 * catches only a synchronous throw, nothing subscribes to reducer events, and
 * the "added to bag" toast fires on the request. Without this the common
 * refusal — a full bag — would read to the player as a successful pickup with
 * the item still lying on the ground. The server stays the authority; this only
 * stops the lie.
 */
export const hasRoomForOne = realizes(
  ConTraceables.CON_044_A_PICKUP_INTO_A_FULL_BAG_IS_REFUSED_NOT_DROPPED,
  function hasRoomForOne(carried: number, capacity: number): boolean {
    return carried < capacity;
  },
);

export type ExpandDecision =
  | { kind: 'expand'; cost: number; slots: number }
  | { kind: 'atMax' }
  | { kind: 'tooPoor'; cost: number };

export const decideExpand = realizes(
  SwTraceables.SW_068_A_BAG_ROW_COSTS_MARKS_AND_THE_PRICE_CLIMBS_WITH_EACH_ROW_BOUGHT,
  function decideExpand(
    currentSlots: number,
    marks: bigint,
    tuning: InventoryTuning,
  ): ExpandDecision {
    if (currentSlots >= maxSlots(tuning)) return { kind: 'atMax' };

    const cost = nextRowCost(currentSlots, tuning);
    if (marks < BigInt(cost)) return { kind: 'tooPoor', cost };

    return {
      kind: 'expand',
      cost,
      slots: currentSlots + tuning.slotsPerRow,
    };
  },
);
