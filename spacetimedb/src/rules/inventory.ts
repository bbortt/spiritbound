// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * rules/inventory.ts — how big a bag is, and what the next row costs.
 * Pure functions: no SpacetimeDB imports, no side effects. Every dial comes in
 * as a parameter (from content/config.json via the reducer module) rather than
 * being read here, so a test can fix the numbers.
 *
 * The bag is the character's, like the marks that pay to widen it and the gear
 * it holds: it opens at the starting size with every life and dies with the
 * character, because the currency it is bought with does.
 */

import {
  realizes,
  SwTraceables,
  ConTraceables,
} from '../../../src/clew/traceables/clew';

/** The `inventory` block of the server config, as these rules consume it. */
export interface InventoryTuning {
  startRows: number;
  slotsPerRow: number;
  maxRows: number;
  rowCostMarks: number;
}

/** The slot count a life opens with. */
export function startingSlots(tuning: InventoryTuning): number {
  return tuning.startRows * tuning.slotsPerRow;
}

/** The slot count no purchase can take the bag past. */
export function maxSlots(tuning: InventoryTuning): number {
  return tuning.maxRows * tuning.slotsPerRow;
}

/**
 * What the next row costs, given the bag's current slot count.
 *
 * The price climbs by its own base with each row already bought, so the first
 * widening is cheap enough to be an obvious early purchase and the last is a
 * decision about a whole life's earnings. A flat price would make the choice
 * "buy them all as soon as you can", which is a chore rather than a decision.
 *
 * Rows bought is derived from the slot count rather than stored beside it:
 * two columns that have to agree is a bug waiting for the first retune of
 * `startRows`.
 */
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

export type ExpandDecision =
  | { kind: 'expand'; cost: number; slots: number }
  | { kind: 'atMax' }
  | { kind: 'tooPoor'; cost: number };

/**
 * Whether this character can widen its bag by a row right now, and what it
 * costs. One decision for both ends of the wire: the panel greys the button
 * out with it and the reducer refuses with it, so a disabled button and a
 * rejected call can never disagree about why.
 */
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

/**
 * Is there room for one more item in a bag of `capacity` slots already holding
 * `carried` of them?
 *
 * `carried` counts the instances that are not equipped. Worn gear is still an
 * `item_instance` row — equipping moves nothing — but it is on the character,
 * not in their bag, and counting it would let a full set of armour fill the
 * starting bag on its own.
 */
export const hasRoomForOne = realizes(
  ConTraceables.CON_044_A_PICKUP_INTO_A_FULL_BAG_IS_REFUSED_NOT_DROPPED,
  function hasRoomForOne(carried: number, capacity: number): boolean {
    return carried < capacity;
  },
);
