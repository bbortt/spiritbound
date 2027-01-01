**Title**
A tutorial hint shows at most once per account, on its trigger event

**Lens**: SW

**Status**: active

**Description**
`nextTutorialHint(trigger, seenIds, tutorialCompleted)`
(`client/src/tutorialHints.ts`) returns the hint declared for `trigger`
unless its id is already in `seenIds` or the account has finished the
tutorial arc, in which case it returns nothing.
Death is the one trigger
the finished-arc test does not apply to, because graduating is itself a
death: `CON-008` raises the flag in the same transaction that sets
`alive = false`, so reading it afterwards would suppress the permadeath
explanation on the very death it describes.
The `seenIds` test still
holds there, so the exception can only ever pay out a hint the account
never received.
`TUTORIAL_HINTS` declares
exactly one hint per trigger, each with a stable id, a title, the text, and a button label.
The scene passes the union of
`accountProgress.unlockedMilestoneIds` and the ids it has drawn this
session, so a hint cannot show twice while it is open or while
`markMilestoneSeen`'s round trip is still in flight.
A hint is recorded when the player closes it, so "at most once" counts closed
hints: one that was still open at a reload is shown again ([SW-097](SW-097-a-tutorial-hint-stays-until-the-player-closes-it.md)).

**Rationale**
The arc `GAME_DESIGN.md` scopes to levels 1-10 "introduces combat, the
spirit system, card equipping, and the first zone", and each of those is
best explained at the moment it first happens rather than at a level
threshold — the thing being explained is the thing that just occurred.

Scoping on `tutorialCompleted` rather than on a level ceiling is what makes
"the first ten levels" correct: a graduated account's next life starts
below level 10 (`SW-053`) and re-fires every one of these events, so a
level test would re-teach the arc to a player who has finished it, while
the account flag never does.

Persisting per account rather than per character is the same decision from
the other side: under permadeath a per-character record would re-explain
the collection on every life.
`accountProgress` already survives death and
already carried an unwritten `unlockedMilestoneIds` column for it.

**Verification Description**
Unit tests assert that each declared trigger yields its hint when nothing
is seen, yields nothing once that id is in `seenIds`, is unaffected by
other ids being seen, and yields nothing for every trigger but death when
`tutorialCompleted` is true — death yielding its hint to a graduated
account that never saw it, and nothing to one that did; plus that the
content declares each trigger exactly once, has unique ids inside the
server's recorded range.

## Relations

**Realizes**

- [SYS-017](SYS-017-the-tutorial-arc-explains-each-mechanic-once-per-account-as-it-first-occurs.md)

**Related**

- [SW-061](SW-061-mark-milestone-seen-records-an-id-once-per-account.md) — where a shown hint is recorded
- [SW-052](SW-052-tutorial-completion-keys-off-the-zones-max-level-and-shows-a-one-time-message.md) — the other one-time message, which needs no persisted flag because its transition cannot recur
- [CON-008](CON-008-first-reaching-level-ten-stamps-tutorial-completed-exactly-once.md) — the flag this selection reads

## Changes

- **2026-12-19** — Exempted the death trigger from the finished-arc test.
  The flag is raised by the death that graduates the account, in the same
  transaction, so the original wording suppressed the permadeath hint on the
  first death at the zone's level cap — the one death it exists to explain.
  The per-id test is unchanged and still bounds it to once per account.
- **2027-01-01** — Replaced the hold duration by a title and a button label, and counted a hint as seen when it is closed (SW-097).
  Hints faded before they were read, and a missed one never came back.
  Which hint an event shows is unchanged.
