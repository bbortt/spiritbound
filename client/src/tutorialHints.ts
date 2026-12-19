// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * tutorialHints.ts — the hints shown once each during the tutorial arc, and
 * the pure rule for which one a trigger should show.
 *
 * `GAME_DESIGN.md` scopes levels 1-10 as the arc that "introduces combat, the
 * spirit system, card equipping, and the first zone"; there is one hint per
 * thing a player cannot learn by looking. Each fires on a real event rather
 * than at a level threshold, because the thing being explained is the thing
 * that just happened.
 *
 * Pure data and one selector: no Phaser, no connection, no side effects. The
 * scene owns when a trigger occurred and how a hint is drawn; this file owns
 * which hint that is and whether it is still owed.
 */

import { realizes, SwTraceables } from '../../src/clew/traceables/clew';

/**
 * The events a hint can hang off. Each one is a transition the scene already
 * detects for its own reasons — see GameScene's subscription handlers.
 */
export type HintTrigger =
  | 'firstEnemyAggro'
  | 'firstCardDrop'
  | 'firstCardOwned'
  | 'firstSpiritProximity'
  | 'firstGearDrop'
  | 'firstLevelUp'
  | 'firstDeath';

export interface TutorialHint {
  /**
   * Stable identity, persisted per account in
   * `accountProgress.unlockedMilestoneIds`.
   *
   * These ids are written into live databases, so they are append-only:
   * renumbering one re-shows a hint every player has already dismissed, and
   * reusing a retired id silently suppresses a new hint for everyone who saw
   * the old one. Retire by deleting the entry and never reissuing its id.
   */
  readonly id: number;
  readonly trigger: HintTrigger;
  readonly text: string;
  /** How long the toast holds, sized to the reading length of `text`. */
  readonly holdMs: number;
}

/**
 * The highest id this client will ever ask the server to record. The server
 * enforces its own matching ceiling to bound the stored array; this is only
 * the assertion that the content below stays inside it.
 */
export const MILESTONE_ID_MAX = 64;

/**
 * Controls referenced below, as GameScene binds them: left click moves, right
 * click swings, `1` casts Ember Strike, `F` picks up, `E` opens the spirit
 * panel, `C` the collection, `I` the bag.
 */
const HINTS: readonly TutorialHint[] = [
  {
    id: 1,
    trigger: 'firstEnemyAggro',
    text:
      'It has noticed you.\n' +
      'Right-click to swing, press 1 for Ember Strike.\n' +
      'Break off and your wounds close on their own.',
    holdMs: 6000,
  },
  {
    id: 2,
    trigger: 'firstCardDrop',
    text:
      'A card.\n' +
      'Stand over it and press F to take it — it lies there for a minute, then it is gone.',
    holdMs: 5000,
  },
  {
    id: 3,
    trigger: 'firstCardOwned',
    text:
      'Cards sit in your collection — press C to look.\n' +
      'Holding one is not wielding it: a card only does something once you equip it at a spirit.',
    holdMs: 7000,
  },
  {
    id: 4,
    trigger: 'firstSpiritProximity',
    text:
      'Your spirit.\n' +
      'Press E beside it to manage your hand.\n' +
      'Feed it cards you do not want and its level rises — and its level is what decides how much you keep when you die.',
    holdMs: 8500,
  },
  {
    id: 5,
    trigger: 'firstGearDrop',
    text:
      'Gear is not a card.\n' +
      'F to bag it, I to open the bag.\n' +
      'Everything you are wearing is destroyed when you die, every time.',
    holdMs: 6000,
  },
  {
    id: 6,
    trigger: 'firstLevelUp',
    text:
      'A level.\n' +
      'Each one refills your HP and MP outright.\n' +
      'Hollow Vale stops paying XP once you reach level 10 — that is the end of the valley, not of the game.',
    holdMs: 7500,
  },
  {
    id: 7,
    trigger: 'firstDeath',
    text:
      'That character is gone for good.\n' +
      'Only the cards you attuned at your spirit come with you.\n' +
      'Everything else — your gear, your level, the rest of your collection — stays here.',
    holdMs: 9000,
  },
];

export const TUTORIAL_HINTS = HINTS;

/**
 * The hint this trigger still owes, or `undefined`.
 *
 * `tutorialCompleted` is the account's "has finished the arc" flag, so a
 * graduated account is taught nothing even though its next life starts at a
 * low level and re-fires every one of these events. That flag, rather than a
 * level ceiling, is what scopes these to the first ten levels: a character
 * can be below level 10 on an account that is long past them.
 *
 * Death is the exception, because graduating *is* a death: the server raises
 * the flag in the same transaction that sets `alive = false`, so a client
 * reading it afterwards would find the arc already finished and swallow the
 * permadeath hint on the one death it exists for — the first. The id list
 * still bounds it to once per account, so the exception only ever pays out a
 * hint the account is genuinely still owed.
 */
export const nextTutorialHint = realizes(
  SwTraceables.SW_060_A_TUTORIAL_HINT_SHOWS_AT_MOST_ONCE_PER_ACCOUNT_ON_ITS_TRIGGER_EVENT,
  function nextTutorialHint(
    trigger: HintTrigger,
    seenIds: readonly number[],
    tutorialCompleted: boolean,
  ): TutorialHint | undefined {
    if (tutorialCompleted && trigger !== 'firstDeath') return undefined;

    const hint = HINTS.find((candidate) => candidate.trigger === trigger);
    if (!hint) return undefined;

    return seenIds.includes(hint.id) ? undefined : hint;
  },
);
