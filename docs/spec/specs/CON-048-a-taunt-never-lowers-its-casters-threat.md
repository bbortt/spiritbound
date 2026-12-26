**Title**
A taunt never lowers its caster's threat

**Lens**: CON

**Status**: active

**Description**
The threat written for a taunt is never less than what the caster already holds on that enemy.
A taunt may create a row where there was none and may raise an existing row, but it may never subtract from one.
The only downward write to an `enemy_threat` row remains the wholesale delete when the enemy dies or resets.

**Rationale**
The taunt is the tank's own tool, so a tank that taunted and lost standing would be punished for using the ability it is built around.
It also keeps the ledger's growth invariant true for every writer: a second writer that could lower a row would break the rule the re-target comparison depends on, which is that a row records what the fight has produced so far.
Making the written figure a maximum rather than an absolute assignment is what buys both at once — the formula cannot read below the standing it is measured against.

**Verification Description**
`spacetimedb/src/rules/enemyAi.test.ts` asserts the figure returned for a taunt is greater than or equal to the caster's own standing in every enumerated case, including the caster already holding the greatest threat, a tie, an empty ledger and an all-negative ledger.
The reducer writes that returned figure over the existing row, and the integration cast reads the row back after the taunt to show it moved upward.
The function is a maximum by construction, so a regression that inverted it fails the unit assertions first.

## Relations

**Related**

- [SW-075](SW-075-a-taunt-sets-the-casters-threat-twenty-percent-above-the-highest-threat-never-below-its-own-standing.md) — the figure this bounds
- [CON-046](CON-046-threat-only-grows-within-an-enemys-life-and-nothing-ever-decays-it.md) — the growth invariant this keeps true for the new writer
- [SW-073](SW-073-an-enemys-threat-rows-are-cleared-when-it-dies-and-when-it-resets.md) — the only remaining downward write
