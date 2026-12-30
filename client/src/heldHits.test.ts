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
        hits.show(say('damage'));
        hits.show(say('death'));
        hits.update(99);
        expect(log).toEqual([]);
        hits.update(100);
        expect(log).toEqual(['flash', 'damage', 'death']);
        hits.update(200);
        expect(log).toHaveLength(3);
      });

      it('shows a late answer, or one with no attack under way, at once', () => {
        const { hits, log, say } = setup();
        hits.show(say('someone else'));
        hits.expect(100, say('flash'));
        hits.update(120);
        hits.show(say('late'));
        expect(log).toEqual(['someone else', 'flash', 'late']);
      });

      it('does not let a second cast postpone the first', () => {
        const { hits, log, say } = setup();
        hits.expect(100, say('first'));
        hits.show(say('damage'));
        hits.expect(250, say('second'));
        hits.update(100);
        expect(log).toEqual(['first', 'damage']);
        hits.update(250);
        expect(log).toEqual(['first', 'damage', 'second']);
      });

      it('drops everything pending on a respawn', () => {
        const { hits, log, say } = setup();
        hits.expect(100, say('flash'));
        hits.show(say('damage'));
        hits.drop();
        hits.update(500);
        expect(log).toEqual([]);
      });
    });
  },
);
