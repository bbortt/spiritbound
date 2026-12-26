**Title**
An engaged enemy switches target only when a challenger beats the held target's threat by ten percent

**Lens**: SW

**Status**: active

**Description**
In the `chasing`, `casting` and `cooldown` branches of `enemyTick`, an
enemy that still holds a live target reads its `enemy_threat` rows —
restricted to characters that still exist and are alive — and decides
whether to switch.
The highest-threat character wins, but only when its threat strictly
exceeds the held target's threat multiplied by `1.1`; a held target
with no row at all counts as zero, so the first character to damage a
proximity-acquired target takes it.
Ties resolve to the first row in input order, and a tie that involves
the held target never moves the enemy.
If the held target is dead or gone, target loss keeps precedence and no
re-target is attempted, so the existing transition to `resetting` still
fires.
The `idle` → `chasing` transition is not a caller: acquisition stays
proximity-based.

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

**Verification Description**
`spacetimedb/src/rules/enemyAi.test.ts` unit-tests the pure decision
with fixed rows: no switch below the band, a switch above it, no switch
at exactly the band, a held target with no row, ties both with and
without the held target, and an empty ledger.
Each branch of the decision is covered by a test that fails if the
branch is inverted.

## Relations

**Realizes**

- [SYS-003](SYS-003-enemies-aggro-chase-and-attack-under-server-authority.md)

**Related**

- [SW-010](SW-010-idle-enemy-aggroes-onto-closest-character-in-range.md) — the acquisition rule this decision must not touch
- [SW-011](SW-011-chasing-enemy-attacks-resets-or-closes-distance.md) — one of the three branches the decision is called from
- [SW-013](SW-013-cooldown-recasts-on-timer-or-re-engages-if-target-moved-out-of-range.md) — another of them
- [SW-070](SW-070-an-enemy-in-reach-swings-at-its-own-target-on-its-own-cadence.md) — the swing cadence that made `cooldown` a third call site
- [CON-047](CON-047-acquisition-stays-proximity-based-because-threat-retargets-a-fight-and-never-starts-one.md)
