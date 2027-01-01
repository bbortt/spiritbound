// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * client/src/restart.ts — the one-shot mark that says a reload continues a
 * session rather than beginning one.
 *
 * A stale token is recovered from by clearing it and reloading the page
 * (`db.ts`). Before the landing page that reload went straight back into the
 * game; after it, the player would be dropped in front of a button they had
 * already pressed, with a different drawing behind it, and nothing saying why.
 *
 * `sessionStorage`, not `localStorage`: the mark belongs to this tab and this
 * visit. A second tab is a separate arrival and should be greeted.
 */

import { realizes, SwTraceables } from '../../src/clew/traceables/clew';
import type { StorageLike } from './auth/tokenStore';

export const RESTART_KEY = 'sb_restarting';

/** Says the next load of this tab is the same visit, continuing. */
export const markRestart = realizes(
  SwTraceables.SW_100_A_LANDING_PAGE_STANDS_BEFORE_THE_GAME,
  function markRestart(storage: StorageLike): void {
    storage.setItem(RESTART_KEY, '1');
  },
);

/**
 * Reads the mark and removes it, so only the load it was left for skips the
 * landing page. Without the removal a single stale token would hide the page
 * for the rest of the visit.
 */
export const takeRestart = realizes(
  SwTraceables.SW_100_A_LANDING_PAGE_STANDS_BEFORE_THE_GAME,
  function takeRestart(storage: StorageLike): boolean {
    const marked = storage.getItem(RESTART_KEY) !== null;
    if (marked) storage.removeItem(RESTART_KEY);
    return marked;
  },
);
