// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { realizes, SwTraceables } from '../../src/clew/traceables/clew';
import { REACH_MS } from './castEffects';

/**
 * Holds what the server says about one enemy until the attack that caused it
 * is seen to arrive. Nothing links an answer to its cast, so whatever arrives
 * during a wait is shown together, once every effect that was already
 * travelling has had time to reach the enemy.
 */
export const HeldHits = realizes(
  SwTraceables.SW_089_A_HIT_IS_SHOWN_WHEN_THE_EFFECT_REACHES_THE_ENEMY_WITHIN_200_MILLISECONDS,
  class HeldHits {
    private impacts: { at: number; land: () => void }[] = [];
    private results: { due: number; show: () => void }[] = [];

    /** An attack was sent; `land` runs when its effect arrives at `at`. */
    expect(at: number, land: () => void) {
      this.impacts.push({ at, land });
    }

    /**
     * Shows a result now, or once the effects already on their way have
     * landed. `now` is the clock at the moment the answer arrived.
     *
     * The due time is the latest impact pending *at this moment*, not the
     * first one to land: a second cast that is closer, or simply shorter
     * ranged, lands sooner, and releasing the answer then would put the number
     * on screen before the blow it belongs to — the exact thing this spec's
     * rationale exists to prevent.
     *
     * It is deliberately not recomputed when a later result joins the queue,
     * and it is capped at one full reach from `now`, so an answer can never be
     * pushed out behind a cast fired after it arrived. The caller passes the
     * clock rather than letting this remember one, because a `HeldHits` is
     * built per enemy and a remembered clock starts at zero — which would put
     * the cap in the past for every answer about a freshly spawned enemy.
     */
    show(now: number, result: () => void) {
      let latest = -Infinity;
      for (const impact of this.impacts)
        if (impact.at > latest) latest = impact.at;
      if (latest === -Infinity) {
        result();
        return;
      }
      this.results.push({
        due: Math.min(latest, now + REACH_MS),
        show: result,
      });
    }

    /** Call every frame. */
    update(now: number) {
      // Called for every enemy on screen, every frame, and almost always with
      // nothing pending. Leaving early keeps the idle path from allocating
      // the two filter results below per enemy per frame.
      if (this.impacts.length === 0 && this.results.length === 0) return;
      const landed = this.impacts.filter((impact) => impact.at <= now);
      const ready = this.results.filter((result) => result.due <= now);
      if (landed.length === 0 && ready.length === 0) return;
      this.impacts = this.impacts.filter((impact) => impact.at > now);
      this.results = this.results.filter((result) => result.due > now);
      for (const { land } of landed) land();
      for (const { show } of ready) show();
    }

    /** The enemy respawned: nothing pending is about it any more. */
    drop() {
      this.impacts = [];
      this.results = [];
    }
  },
);
export type HeldHits = InstanceType<typeof HeldHits>;
