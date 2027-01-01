**Title**
Event-triggered tutorial hints — the arc finally explains itself

**Status**: active

**Business Value**
`GAME_DESIGN.md` makes levels 1-10 "the Foundation (tutorial arc)", the
stretch that "introduces combat, the spirit system, card equipping, and the
first zone", and budgets 3-5 hours of first playthrough for it.
The slice
ships every one of those mechanics and introduces none of them.
A new
account wakes in Hollow Vale with an empty collection, a spirit whose
purpose is never stated, a right-click attack nothing mentions, and no
warning that gear is destroyed on death while only attuned cards survive
it.
The prologue (`STR-015`) sells the premise and then hands the player a
game with no instructions.

The two rules that punish not knowing them are exactly the two nothing
explains: gear is destroyed on death, every time (`SW-026`), and a card
only survives if it was attuned at a spirit beforehand (`SW-022`).
Both are
learned today by losing something.

**Problem / Context**
`accountProgress.unlockedMilestoneIds` has been in the schema since the
account table was written and is read by nothing and written by nothing —
the column was scaffolded for this and left empty.

The pieces this needs mostly exist:

1. `GameScene._showToast` already draws a screen-space message, but with a
   fixed 1.6 s hold sized for "Picked up: Worn Dagger" — far too short for a
   sentence that explains a mechanic.
2. Every trigger worth hanging a hint on is already a transition the scene
   detects for its own reasons: `cardDrop.onInsert`, `itemDrop.onInsert`,
   the level increase in `_onCharUpdate`, the death branch beside it, the
   `nearSpirit` edge in `update`, and the aggro-state change in
   `_onEnemyUpdate`.
3. `markPrologueSeen` is the shape for an account-scoped, server-held,
   at-most-once flag (`CON-036`).

What does not exist is any record of _which_ explanations an account has
already had, and under permadeath that record cannot live on the character:
a per-character one would re-teach the entire arc on every life, which is
the opposite of the design's "skippable on all subsequent lives".

**Solution Approach**
One hint per mechanic, fired on the event that first demonstrates it,
recorded per account:

- `client/src/tutorialHints.ts` declares `TUTORIAL_HINTS` — one entry per
  trigger, each with a stable persisted id, its text, and a hold sized to
  that text — plus the pure selector `nextTutorialHint`.
  Content and rule
  are pure and unit-tested; the scene owns only _when_ and _how it is
  drawn_, matching the `prologueBeats.ts` / `PrologueScene.ts` split.
- `GameScene._maybeShowHint(trigger)` reads the account row live, unions
  `unlockedMilestoneIds` with the ids drawn this session, draws the toast,
  and calls the reducer.
  The session set exists because the reducer is a
  round trip: two triggers in one frame is normal, since a kill can drop a
  card and a gear piece together.
- `markMilestoneSeen({ milestoneId })` appends idempotently, bounded by a
  server-side ceiling so a public `u32` reducer cannot grow the array
  without limit.
  The server stays ignorant of what ids mean, so adding a
  hint is a client-only change.
- `_showToast` grows one optional `holdMs` parameter, defaulted to the
  existing 1.6 s, so every current caller is untouched.

Scoping is on `accountProgress.tutorialCompleted`, not a level ceiling: a
graduated account's next life starts below level 10 (`SW-053`) and re-fires
every one of these events, so a level test would re-teach the arc to
someone who has finished it.

**Acceptance Criteria**

- On a fresh account, each of the seven mechanics is explained on its first
  occurrence, and the explanation names the control that actually performs
  it.
- No hint appears a second time, on that life or any later one, including
  across a disconnect.
- An account with `tutorialCompleted` true sees none of them.
- Two triggers firing in the same frame produce two different hints, never
  the same one twice.
- `unlockedMilestoneIds` cannot exceed the server's ceiling however
  `markMilestoneSeen` is called, and an out-of-range id is rejected rather
  than ignored.
- The existing 1.6 s pickup toasts are unchanged.
- Every spec below is anchored, with the selection rule and content
  invariants under `vitest` and the reducer's dedupe, bound and persistence
  under the integration suite.

**Out of scope**

- **A modal, dismissable, or replayable tutorial UI.**
  These are toasts on
  the existing primitive; a hint missed while the player was reading
  something else is gone.
  A hint log or a "show me that again" affordance is
  its own increment, and the persisted ids are what would make it cheap.
- **Teaching the arc's pacing.** Nothing here tells a player how far level
  10 is or that Hollow Vale is the only zone; the level-up hint names the
  ceiling and stops there.
- **Localisation.** The strings are English literals in the content module,
  like `zone.masteredMessage` and every card name.
- **Tutorial skip as a player-facing choice** (`GAME_DESIGN.md`'s
  "tutorial skip, unlocked at level 10") — the flag is read here, never
  offered.
- Hints for mechanics outside the arc's four topics: merging, trading,
  dungeons, groups and the boss cycle are all post-10 or unbuilt.

## Relations

**Realizes**

- [SYS-017](../specs/SYS-017-the-tutorial-arc-explains-each-mechanic-once-per-account-as-it-first-occurs.md) — the system-level capability
- [SW-060](../specs/SW-060-a-tutorial-hint-shows-at-most-once-per-account-on-its-trigger-event.md)
- [SW-061](../specs/SW-061-mark-milestone-seen-records-an-id-once-per-account.md)
- [CON-038](../specs/CON-038-a-milestone-id-outside-the-servers-ceiling-is-rejected.md)

**Related**

- [STR-015](STR-015-the-prologue-plays-once-per-account-before-the-first-life.md) — the other once-per-account introduction, which this follows into the game
- [CON-036](../specs/CON-036-the-prologue-flag-is-account-scoped-server-held-and-flips-at-most-once.md) — the flag shape this copies
- [CON-008](../specs/CON-008-first-reaching-level-ten-stamps-tutorial-completed-exactly-once.md) — where the arc ends and these stop
- [SW-052](../specs/SW-052-tutorial-completion-keys-off-the-zones-max-level-and-shows-a-one-time-message.md) — the one-time message that needs no persisted flag, and why this one does

## Changes

- **2027-01-01** — Hints are no longer toasts with a hold duration.
  They are framed notes that stay until the player closes them ([SW-097](../specs/SW-097-a-tutorial-hint-stays-until-the-player-closes-it.md), GitHub issue #217), which brings the dismissable hint listed under "Out of scope" into the game.
