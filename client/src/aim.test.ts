// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, expect, it } from 'vitest';
import { SwTraceables, verifies } from '../../src/clew/traceables/clew';
import { Aim, cancelAims } from './aim';

verifies(
  SwTraceables.SW_090_A_CANCELLED_AIM_STAYS_CANCELLED_UNTIL_THE_KEY_IS_PRESSED_AGAIN,
  () => {
    describe('Aim', () => {
      it('casts once when the key is released', () => {
        const aim = new Aim();
        aim.press(false);
        aim.press(true);
        expect(aim.release()).toBe(true);
        expect(aim.release()).toBe(false);
      });

      it('casts nothing after a cancel, however long the key is held', () => {
        const aim = new Aim();
        aim.press(false);
        aim.cancel();
        aim.press(true);
        aim.press(true);
        expect(aim.active).toBe(false);
        expect(aim.release()).toBe(false);
      });

      it('aims again on a new press', () => {
        const aim = new Aim();
        aim.press(false);
        aim.cancel();
        aim.release();
        aim.press(false);
        expect(aim.release()).toBe(true);
      });

      it('uses up a click only when it cancelled something, and cancels all', () => {
        const aims = [new Aim(), new Aim(), new Aim()];
        expect(cancelAims(aims)).toBe(false);
        aims[0].press(false);
        aims[2].press(false);
        expect(cancelAims(aims)).toBe(true);
        expect(aims.some((aim) => aim.active)).toBe(false);
      });
    });
  },
);
