// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { realizes, SwTraceables } from '../../src/clew/traceables/clew';

/** Whether a card's key is held to aim, and whether letting go casts. */
export const Aim = realizes(
  SwTraceables.SW_090_A_CANCELLED_AIM_STAYS_CANCELLED_UNTIL_THE_KEY_IS_PRESSED_AGAIN,
  class Aim {
    private aiming = false;

    get active() {
      return this.aiming;
    }

    /** `repeat` is the keyboard repeating a held key, which is not a press. */
    press(repeat: boolean) {
      if (!repeat) this.aiming = true;
    }

    /** True if letting go of the key casts. */
    release(): boolean {
      return this.cancel();
    }

    /** True if there was an aim to cancel. */
    cancel(): boolean {
      const was = this.aiming;
      this.aiming = false;
      return was;
    }
  },
);
export type Aim = InstanceType<typeof Aim>;

/** Cancels every aim; true if that used up the click. */
export function cancelAims(aims: Iterable<{ cancel(): boolean }>): boolean {
  let any = false;
  for (const aim of aims) any = aim.cancel() || any;
  return any;
}
