// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * rules/currency.ts — how much a kill pays in marks.
 * Pure functions: no SpacetimeDB imports, no side effects. The rate comes in
 * as a parameter (from content/config.json via the reducer module) rather
 * than being read here, so the rule stays independent of the operator's
 * config file and a test can fix the number.
 *
 * Marks are the body's money: they live on the character row, are earned
 * from kills, and are destroyed with the character that carried them — the
 * two specs in docs/spec/specs/ that open with those words pin it down.
 */

import { realizes, SwTraceables } from '../../../src/clew/traceables/clew';

/**
 * What one kill pays in marks, given the configured per-kill base and the XP
 * that same kill awarded.
 *
 * The currency rides XP's own eligibility rather than inventing a second one:
 * a kill that pays no XP — the killer has out-levelled the zone, or is far
 * enough above the enemy for the falloff to have reached zero — pays no
 * marks either. Two independent gates would eventually disagree, and the
 * version that disagreed in the player's favour would be a farm no level
 * cap could close.
 *
 * The base is flat per kill for now (a first pass documented in
 * docs/BALANCE.md): nothing in the game spends marks yet, so there is no
 * curve to tune against.
 */
export const computeKillMarks = realizes(
  SwTraceables.SW_065_A_KILL_THAT_PAYS_XP_ALSO_PAYS_MARKS,
  function computeKillMarks(
    baseMarksPerKill: number,
    xpReward: number,
  ): number {
    if (xpReward <= 0) return 0;
    return Math.max(0, baseMarksPerKill);
  },
);
