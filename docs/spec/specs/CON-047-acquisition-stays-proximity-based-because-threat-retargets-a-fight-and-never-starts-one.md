**Title**
Acquisition stays proximity-based because threat retargets a fight and never starts one

**Lens**: CON

**Status**: active

**Description**
The `idle` → `chasing` transition must keep choosing the closest living
character inside `aggroRangePx`, with no read of the threat ledger.
Threat may only be consulted in the `chasing`, `casting` and `cooldown`
branches — the states an enemy is already committed to.
A character who has never touched an enemy can never become that
enemy's target through threat, however much damage it deals to
something else.
Clearing the ledger on that transition is not a read of it: the choice
is still made by proximity alone, and the delete only keeps an earlier
fight's numbers from influencing the next one.

**Rationale**
Acquisition answers "who starts this fight", which is a question about
space; threat answers "who keeps it", which is a question about the
fight itself.
Letting damage decide the first question would make a ranged character
pull every enemy in a room without ever being near one, and would
silently invalidate `SW-010` and the chase behaviour built on it.
Keeping the two rules in separate states is also what lets both be
reasoned about alone: proximity for the start, damage for the middle.

**Verification Description**
`spacetimedb/src/rules/enemyAi.test.ts` keeps `SW-010`'s acquisition
tests passing unchanged, and asserts the re-target decision is a
separate function called only from the combat branches.
The state machine's own branch structure is reviewed whenever
`enemyTick` gains a transition.

## Relations

**Related**

- [SW-010](SW-010-idle-enemy-aggroes-onto-closest-character-in-range.md) — the acquisition rule this protects
- [SW-011](SW-011-chasing-enemy-attacks-resets-or-closes-distance.md) — the first state threat is allowed to run in
- [SW-072](SW-072-an-engaged-enemy-switches-target-only-when-a-challenger-beats-the-held-targets-threat-by-ten-percent.md) — the rule this bounds to combat states

## Changes

- **2026-12-26** — The description now says explicitly that clearing the
  ledger on acquisition does not breach this constraint.
  The acquisition clear added at the same time as this amendment is a
  write, not a read, so proximity still owns the whole transition.
