**Title**
Acquisition stays proximity-based because threat retargets a fight and never starts one

**Lens**: CON

**Status**: active

**Description**
The `idle` → `chasing` transition has exactly two ways to choose a target,
and neither of them reads the threat ledger.
Ordinarily it picks the closest living character inside `aggroRangePx`.
A taunt that has stamped a forced target onto the enemy may instead name that
character directly — but only while the target's own window has not expired
and only if the character is one the enemy could turn on: alive, in the
enemy's own zone, inside `deaggroRangePx`, which is where
`aggroRangePx` sits anyway.
Neither path consults `enemy_threat`.
Threat may only be consulted in the `chasing`, `casting` and `cooldown`
branches — the states an enemy is already committed to.
A character who has never touched an enemy, and whom no taunt has named, can
never become that enemy's target through threat, however much damage it deals
to something else.
The taunt path is a write of one column by one cast, not a read of the
ledger, so it does not make damage a way to start a fight: it is the tank's
card, it costs a cast and a cooldown, and it expires.

**Rationale**
Acquisition answers "who starts this fight", which is a question about
space; threat answers "who keeps it", which is a question about the
fight itself.
Letting damage decide the first question would make a ranged character
pull every enemy in a room without ever being near one, and would
silently invalidate `SW-010` and the chase behaviour built on it.
Keeping the two rules in separate states is also what lets both be
reasoned about alone: proximity for the start, damage for the middle.
The taunt path is not damage deciding the first question: it is a
character spending a cast to answer it, gated on the same reach the
re-target decision already enforces, and it expires with the rest of the
window.
Without it an opening taunt is a no-op — every term in the threat figure
is zero on an empty ledger, so the cast spent MP and the enemy kept
whoever proximity handed it — and a tank could never choose which fight
it is in.
Proximity still owns every acquisition no taunt makes, which is the half
of this constraint that `SW-010` and the chase behaviour rest on.

**Verification Description**
`spacetimedb/src/rules/enemyAi.test.ts` keeps `SW-010`'s acquisition
tests passing unchanged, and asserts the re-target decision is a
separate function called only from the combat branches.
The forced-target gate is unit-tested there against the same character
positions `eligibleThreatChallengers` is tested against, and the two
have to agree character by character — which is what keeps the taunt
path from becoming a second opinion about reach.
`spacetimedb/src/tauntWriteOrder.test.ts` pins the order the taunt runs
its acquisition in relative to its own writes, and
`spacetimedb/integration/cast.integration.test.ts` casts the shipped
taunt card at an idle enemy and reads the enemy row back.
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

- **2026-12-27** — The `idle` → `chasing` transition gained a second way to
  choose its target: a taunt's forced target, while its window is live and
  only for a character the enemy could turn on.
  An opening taunt made the old wording false — acquisition was no longer
  proximity's alone — so the description now names both paths and says
  plainly that neither reads the ledger.
  The constraint itself is unchanged in force: damage still cannot start a
  fight, and proximity still owns every acquisition no taunt makes.
  The description, the rationale and the verification description follow;
  the title keeps the reason the constraint exists, which is the half that
  threat may retarget a fight and never start one.
