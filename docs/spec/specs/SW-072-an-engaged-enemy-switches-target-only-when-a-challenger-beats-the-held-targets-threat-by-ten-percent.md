**Title**
An engaged enemy switches target only when a challenger beats the held target's threat by ten percent

**Lens**: SW

**Status**: active

**Description**
In the `chasing`, `casting` and `cooldown` branches of `enemyTick`, an
enemy that still holds a live target reads its `enemy_threat` rows and
decides whether to switch.
A row is only offered if its holder still exists, is alive, stands in
the enemy's own zone, and is within `deaggroRangePx` of the enemy —
the same range `decideChasing` deaggros on, so a challenger the enemy
cannot reach cannot win the fight either.
The highest-threat character wins, but only when its threat strictly
exceeds the held target's threat multiplied by `1.1`; a held target
with no row at all counts as zero, so the first character to damage a
proximity-acquired target takes it.
Ties resolve to the first row in input order, and a tie that involves
the held target never moves the enemy.
If the held target is dead or gone, target loss keeps precedence and no
re-target is attempted, so the existing transition to `resetting` still
fires.
The held target is put to that same eligibility rule before any
challenger is read: if it has left the zone or been kited beyond
`deaggroRangePx`, the enemy keeps it and no switch is considered, which
leaves the deaggro that should follow free to happen.
The `idle` → `chasing` transition is not a caller of this decision: it
acquires by proximity, or onto a taunt's forced target, but never by
reading this ledger.

**Rationale**
The `1.1` band is hysteresis, and without it the enemy would re-decide
every 500 ms tick: a challenger sitting level with the held target
would swap places with it on each tick, and neither of them would end up
being fought.
A band expressed as a ratio rather than a flat margin means the rule
behaves the same whether a fight has produced fifty damage or five
thousand.
Restricting the decision to living characters keeps a departed
challenger's old damage from ever being able to win, and gating on a
still-live held target keeps this rule from quietly overriding what
target loss means.
Restricting it to the enemy's own zone and to `deaggroRangePx` keeps the
switch from being undone by the very next check: a caster beyond that
range could out-damage the character in reach, take the target, and lose
the enemy to that same tick's deaggro — the enemy would clear its ledger
and walk home healing while the character actually in reach went
unfought.
A character in another zone is not in this fight at all, so its row is a
record of a fight that has ended, not a claim on this one.
Measuring the held target by that rule first is what stops the filter
turning on the character it is meant to protect: a tank kited past the
range is filtered out of its own comparison, its threat then reads as
zero, and a bystander holding a single hit would take an enemy that
should have been walking home instead.

**Verification Description**
`spacetimedb/src/rules/enemyAi.test.ts` unit-tests the pure decision
with fixed rows: no switch below the band, a switch above it, no switch
at exactly the band, a held target with no row, ties both with and
without the held target, an empty ledger, and a negative held threat
measured from zero.
The eligibility filter is unit-tested beside it: a dead holder, a holder
in another zone, a holder beyond `deaggroRangePx`, a holder standing
exactly at `deaggroRangePx`, and input order preserved.
The predicate the filter is built from is tested in its own right, since
the held-target guard calls it directly: in reach, exactly at the range,
one pixel past it, out of zone, dead, and agreeing with the filter
candidate by candidate.
Each branch of all three functions is covered by a test that fails if
the branch is inverted.

## Relations

**Realizes**

- [SYS-003](SYS-003-enemies-aggro-chase-and-attack-under-server-authority.md)

**Related**

- [SW-010](SW-010-idle-enemy-aggroes-onto-closest-character-in-range.md) — the acquisition rule this decision must not touch
- [SW-011](SW-011-chasing-enemy-attacks-resets-or-closes-distance.md) — one of the three branches the decision is called from
- [SW-013](SW-013-cooldown-recasts-on-timer-or-re-engages-if-target-moved-out-of-range.md) — another of them
- [SW-070](SW-070-an-enemy-in-reach-swings-at-its-own-target-on-its-own-cadence.md) — the swing cadence that made `cooldown` a third call site
- [CON-047](CON-047-acquisition-stays-proximity-based-because-threat-retargets-a-fight-and-never-starts-one.md)

## Changes

- **2026-12-26** — The held target is now measured by the eligibility rule
  before any challenger is read, and the enemy keeps it when it fails.
  Without that check the filter removed a kited held target from its own
  comparison, so its threat read as zero and any bystander with a single
  hit took the enemy — kiting past `deaggroRangePx` stopped costing
  anything and the reset never happened.
  The rule is now one pure predicate used by both the filter and the guard,
  so the two cannot drift apart.
- **2026-12-26** — Eligibility now includes the holder's zone and its
  distance from the enemy, not only its liveness.
  A challenger outside `deaggroRangePx` could take the target and then
  lose the enemy to that same tick's deaggro, so the band was deciding
  fights the state machine immediately undid.
  The filter lives as a pure function in `spacetimedb/src/rules/enemyAi.ts`,
  which is what makes each of its three conditions unit-testable.
- **2026-12-26** — The band is measured against the held target's threat
  clamped at zero, so a negative held threat can no longer invert the
  comparison, and the verification description records the tests for
  both additions.
- **2026-12-27** — The description's closing sentence stops claiming
  acquisition is proximity-only, because a taunt can now name the target
  directly.
  Nothing about this decision changed: the idle branch still never calls
  `pickThreatTarget`, and the forced target is gated on the same
  `isWithinThreatReach` predicate this filter is built from, so a taunt
  cannot hand over an enemy this rule would then refuse.
  The title and the id are unchanged, since the decision they name — a
  challenger has to beat the held target by ten percent — is still the one
  the code makes.
