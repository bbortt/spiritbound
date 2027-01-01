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
  readonly title: string;
  readonly text: string;
  /** What the player says to close it. */
  readonly button: string;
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
    title: 'It has seen you.',
    text: 'Right-click, and your weapon answers. Press 1, and Ember Strike does. Or walk away: once it is far behind you, your wounds close on their own.',
    button: 'I see it, too.',
  },
  {
    id: 2,
    trigger: 'firstCardDrop',
    title: 'A card, lying in the grass.',
    text: 'Stand over it and press F. It will wait a minute for you. It will not wait two.',
    button: 'Then I will not linger.',
  },
  {
    id: 3,
    trigger: 'firstCardOwned',
    title: 'To hold is not to wield.',
    text: 'Press C to see the cards you carry. They sleep there, every one, until you equip them at your spirit.',
    button: 'Let them sleep a while.',
  },
  {
    id: 4,
    trigger: 'firstSpiritProximity',
    title: 'Your spirit.',
    text: 'Press E beside it to choose the cards you wield. Feed it the ones you can spare, and it grows. Attune the ones you cannot, and it keeps them for you when you die. The stronger it is, the more it can keep.',
    button: 'We understand each other.',
  },
  {
    id: 5,
    trigger: 'firstGearDrop',
    title: 'Gear is not a card.',
    text: 'Press F to take it and I to open your bag. Wear it well, and wear it while you can. When you die it is gone: every piece, every time.',
    button: 'Nothing lasts. I know.',
  },
  {
    id: 6,
    trigger: 'firstLevelUp',
    title: 'You are more than you were.',
    text: 'Your wounds are closed and your mana is full, as they will be with every level. Hollow Vale pays XP until level 10. That is the end of the valley. It is not the end of the road.',
    button: 'The road goes on.',
  },
  {
    id: 7,
    trigger: 'firstDeath',
    title: 'That life is over.',
    text: 'It will not come back, and neither will what it wore. Only the cards you attuned to your spirit come with you. The rest stays here: the gear, the level, and the cards you meant to save.',
    button: 'I will remember.',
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
