// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, expect, it } from 'vitest';
import { SwTraceables, verifies } from '../../src/clew/traceables/clew';
import { HeldHits } from './heldHits';

verifies(
  SwTraceables.SW_089_A_HIT_IS_SHOWN_WHEN_THE_EFFECT_REACHES_THE_ENEMY_WITHIN_200_MILLISECONDS,
  () => {
    describe('HeldHits', () => {
      const setup = () => {
        const log: string[] = [];
        return {
          hits: new HeldHits(),
          log,
          say: (s: string) => () => log.push(s),
        };
      };

      it('holds results until the impact, then shows them in order', () => {
        const { hits, log, say } = setup();
        hits.expect(100, say('flash'));
        hits.show(0, say('damage'));
        hits.show(0, say('death'));
        hits.update(99);
        expect(log).toEqual([]);
        hits.update(100);
        expect(log).toEqual(['flash', 'damage', 'death']);
        hits.update(200);
        expect(log).toHaveLength(3);
      });

      it('shows a late answer, or one with no attack under way, at once', () => {
        const { hits, log, say } = setup();
        hits.show(0, say('someone else'));
        hits.expect(100, say('flash'));
        hits.update(120);
        hits.show(120, say('late'));
        expect(log).toEqual(['someone else', 'flash', 'late']);
      });

      it('does not let a second cast postpone the first', () => {
        const { hits, log, say } = setup();
        hits.expect(100, say('first'));
        hits.show(0, say('damage'));
        hits.expect(250, say('second'));
        hits.update(100);
        expect(log).toEqual(['first', 'damage']);
        hits.update(250);
        expect(log).toEqual(['first', 'damage', 'second']);
      });

      it('does not let a nearer second cast show the first cast’s answer', () => {
        const { hits, log, say } = setup();
        // A long-ranged cast at a distant enemy: its effect needs the full
        // reach to get there.
        hits.expect(200, say('far flash'));
        hits.show(0, say('far damage'));
        // A second cast a moment later whose effect arrives sooner. Before the
        // due time existed, this released 'far damage' at 120 — 80 ms before
        // the blow it belongs to, which is what this spec's rationale forbids.
        hits.expect(120, say('near flash'));

        hits.update(120);
        expect(log).toEqual(['near flash']);

        hits.update(200);
        expect(log).toEqual(['near flash', 'far flash', 'far damage']);
      });

      it('never holds an answer longer than one reach from its arrival', () => {
        const { hits, log, say } = setup();
        hits.expect(150, say('first'));
        // Fired later and further, so its effect lands well after the answer
        // below could reasonably wait for it.
        hits.expect(900, say('much later'));
        hits.show(0, say('damage'));

        // Capped at arrival + 200, not pushed out to the 900 ms impact.
        hits.update(200);
        expect(log).toEqual(['first', 'damage']);
      });

      it('holds an answer about an enemy that spawned long into the session', () => {
        const { hits, log, say } = setup();
        // A HeldHits is built per enemy, so this one is new while the scene
        // clock is already half a minute old. An implementation that
        // remembered its own clock would start it at zero, put the cap in the
        // past, and release the answer on the first frame.
        hits.expect(30_200, say('flash'));
        hits.show(30_008, say('damage'));

        hits.update(30_100);
        expect(log).toEqual([]);

        hits.update(30_200);
        expect(log).toEqual(['flash', 'damage']);
      });

      it('drops everything pending on a respawn', () => {
        const { hits, log, say } = setup();
        hits.expect(100, say('flash'));
        hits.show(0, say('damage'));
        hits.drop();
        hits.update(500);
        expect(log).toEqual([]);
      });
    });
  },
);
