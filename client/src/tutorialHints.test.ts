// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, it, expect } from 'vitest';
import {
  nextTutorialHint,
  TUTORIAL_HINTS,
  MILESTONE_ID_MAX,
  type HintTrigger,
} from './tutorialHints';
import { verifies, SwTraceables } from '../../src/clew/traceables/clew';

const ALL_TRIGGERS: HintTrigger[] = [
  'firstEnemyAggro',
  'firstCardDrop',
  'firstCardOwned',
  'firstSpiritProximity',
  'firstGearDrop',
  'firstLevelUp',
  'firstDeath',
];

verifies(
  SwTraceables.SW_060_A_TUTORIAL_HINT_SHOWS_AT_MOST_ONCE_PER_ACCOUNT_ON_ITS_TRIGGER_EVENT,
  () => {
    describe('nextTutorialHint', () => {
      it('returns the hint for a trigger nothing has seen yet', () => {
        const hint = nextTutorialHint('firstCardDrop', [], false);
        expect(hint?.trigger).toBe('firstCardDrop');
      });

      it('returns nothing once that hint id is recorded', () => {
        const first = nextTutorialHint('firstCardDrop', [], false)!;
        expect(
          nextTutorialHint('firstCardDrop', [first.id], false),
        ).toBeUndefined();
      });

      it('is unaffected by other hints being seen', () => {
        const seen = [1, 2, 3, 4, 5, 6, 7].filter((id) => id !== 7);
        expect(nextTutorialHint('firstDeath', seen, false)?.id).toBe(7);
      });

      // A graduated account re-fires every one of these events on its next
      // life, at a level below the arc it has already finished.
      it.each(ALL_TRIGGERS.filter((t) => t !== 'firstDeath'))(
        'teaches a graduated account nothing on %s',
        (trigger) => {
          expect(nextTutorialHint(trigger, [], true)).toBeUndefined();
        },
      );

      // Graduating *is* a death: the server raises the flag in the same
      // transaction that kills the character, so gating death on the flag
      // would swallow the hint on the first death and every one after it.
      it('still teaches death to a graduated account that never saw it', () => {
        expect(nextTutorialHint('firstDeath', [], true)?.id).toBe(7);
      });

      it('teaches death only once even so', () => {
        expect(nextTutorialHint('firstDeath', [7], true)).toBeUndefined();
      });

      it('has a hint for every declared trigger', () => {
        for (const trigger of ALL_TRIGGERS) {
          expect(nextTutorialHint(trigger, [], false)).toBeDefined();
        }
      });
    });

    describe('TUTORIAL_HINTS content', () => {
      it('covers each trigger exactly once, so selection is unambiguous', () => {
        const triggers = TUTORIAL_HINTS.map((hint) => hint.trigger);
        expect(triggers.sort()).toEqual([...ALL_TRIGGERS].sort());
      });

      // Ids are persisted per account, so a duplicate silently suppresses a
      // hint for everyone who saw its twin.
      it('has unique ids', () => {
        const ids = TUTORIAL_HINTS.map((hint) => hint.id);
        expect(ids).toEqual([...new Set(ids)]);
      });

      it('stays inside the id range the server will record', () => {
        for (const hint of TUTORIAL_HINTS) {
          expect(hint.id).toBeGreaterThanOrEqual(1);
          expect(hint.id).toBeLessThanOrEqual(MILESTONE_ID_MAX);
        }
      });

      it('holds each hint long enough to read', () => {
        for (const hint of TUTORIAL_HINTS) {
          // The content is sized at ~20 characters a second (~240 wpm, an
          // unhurried read); 24 is the bound, leaving room to reword a line
          // without retuning its hold. The floor is the real target: a hint
          // must never inherit the 1.6s hold sized for "Picked up: Dagger".
          expect(hint.holdMs).toBeGreaterThanOrEqual(2500);
          expect(hint.holdMs).toBeGreaterThanOrEqual(
            (hint.text.length / 24) * 1000,
          );
        }
      });
    });
  },
);
