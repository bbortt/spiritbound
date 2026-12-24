// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, expect, it } from 'vitest';

import { computeKillMarks } from './currency';
import { verifies, SwTraceables } from '../../../src/clew/traceables/clew';

verifies(SwTraceables.SW_065_A_KILL_THAT_PAYS_XP_ALSO_PAYS_MARKS, () => {
  describe('computeKillMarks', () => {
    it('pays the configured base for a kill that paid XP', () => {
      expect(computeKillMarks(5, 105)).toBe(5);
      expect(computeKillMarks(5, 1)).toBe(5);
    });

    it('pays nothing for a kill that paid no XP', () => {
      // Zone mastery and the level-gap falloff both reach the caller as a
      // zero XP reward, so this is the single gate the currency inherits.
      expect(computeKillMarks(5, 0)).toBe(0);
    });

    it('pays nothing when the operator has set the rate to zero', () => {
      expect(computeKillMarks(0, 105)).toBe(0);
    });

    it('never returns a negative payout for a negative configured rate', () => {
      // config.json rejects such a rate outright; this keeps the pure rule
      // harmless if it is ever called from somewhere that does not.
      expect(computeKillMarks(-3, 105)).toBe(0);
    });
  });
});
