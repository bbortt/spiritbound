// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, expect, it } from 'vitest';
import { askOnce, dropKey, nearestDrop, type Drop } from './pickup';
import { SwTraceables, verifies } from '../../src/clew/traceables/clew';

const drop = (kind: Drop['kind'], id: bigint, posX: number): Drop => ({
  kind,
  id,
  posX,
  posY: 0,
});

verifies(
  SwTraceables.SW_083_A_PICKUP_IS_ANNOUNCED_WHEN_THE_SERVER_ANSWERS_ONE_REQUEST_PER_DROP,
  () => {
    describe('nearestDrop', () => {
      const far = drop('item', 1n, 50);
      const near = drop('card', 1n, 10);
      const pick = (pending: Drop[], drops = [far, near]) =>
        nearestDrop(0, 0, 80, drops, new Set(pending.map(dropKey)));

      it('takes the nearest, card or item', () => {
        expect(pick([])).toBe(near);
      });

      it('skips one already asked for, even when a card and an item share an id', () => {
        expect(pick([near])).toBe(far);
      });

      it('takes nothing when all are asked for or out of range', () => {
        expect(pick([near, far])).toBeNull();
        expect(pick([], [drop('item', 2n, 80)])).toBeNull();
      });

      it('gives four quick presses four different drops on one spot', () => {
        const pile = [1n, 2n, 3n, 4n].map((id) => drop('item', id, 0));
        const asked: Drop[] = [];
        for (let press = 0; press < 4; press++) asked.push(pick(asked, pile)!);
        expect(new Set(asked)).toEqual(new Set(pile));
      });

      it('holds a drop out of reach until the server has answered', async () => {
        const pending = new Set<string>();
        let answer!: () => void;
        const outstanding = new Promise<void>((resolve) => {
          answer = resolve;
        });
        const asked = askOnce(pending, near, () => outstanding);
        expect(pending.has(dropKey(near))).toBe(true);
        expect(nearestDrop(0, 0, 80, [near], pending)).toBeNull();
        answer();
        await asked;
        expect(pending.has(dropKey(near))).toBe(true);
      });

      it('offers a refused drop again', async () => {
        const pending = new Set<string>();
        const refusal = new Error('drop is gone');
        await expect(
          askOnce(pending, near, () => Promise.reject(refusal)),
        ).rejects.toBe(refusal);
        expect(pending.has(dropKey(near))).toBe(false);
        expect(nearestDrop(0, 0, 80, [near], pending)).toBe(near);
      });
    });
  },
);
