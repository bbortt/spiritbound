// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, expect, it } from 'vitest';
import { SwTraceables, verifies } from '../../src/clew/traceables/clew';
import { markRestart, takeRestart, RESTART_KEY } from './restart';
import type { StorageLike } from './auth/tokenStore';

function fakeStorage(initial: Record<string, string> = {}): StorageLike {
  const items = new Map(Object.entries(initial));
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
}

verifies(SwTraceables.SW_100_A_LANDING_PAGE_STANDS_BEFORE_THE_GAME, () => {
  describe('the mark that a reload continues a visit', () => {
    it('is read back by the load it was left for', () => {
      const storage = fakeStorage();
      markRestart(storage);
      expect(takeRestart(storage)).toBe(true);
    });

    it('is spent by that load, so the next one is greeted again', () => {
      const storage = fakeStorage();
      markRestart(storage);
      takeRestart(storage);
      // Without this, one stale token would hide the landing page for the
      // rest of the visit.
      expect(takeRestart(storage)).toBe(false);
      expect(storage.getItem(RESTART_KEY)).toBeNull();
    });

    it('is absent on an ordinary load', () => {
      expect(takeRestart(fakeStorage())).toBe(false);
    });
  });
});
