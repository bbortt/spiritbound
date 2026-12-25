// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * bagRows.ts — what the inventory panel needs to price a bag row.
 *
 * The *rules* are imported from spacetimedb/src/rules/inventory.ts rather than
 * copied: they are pure functions over numbers with no SpacetimeDB imports, so
 * there is nothing to gain by having two of them and a drift to lose. This is
 * the one half of the xpReward.ts / levelCurve.ts / handSlots.ts pattern worth
 * keeping — the other half, duplicating the operator's numbers, stays, because
 * shipping content/config.json to every browser for four integers is the thing
 * the XP duplicate's own spec decided against.
 */

export {
  decideExpand,
  hasRoomForOne,
  maxSlots,
  nextRowCost,
  startingSlots,
  type ExpandDecision,
  type InventoryTuning,
} from '../../spacetimedb/src/rules/inventory';

import type { InventoryTuning } from '../../spacetimedb/src/rules/inventory';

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
