**Title**
A taunt never lowers its caster's threat

**Lens**: CON

**Status**: active

**Description**
The threat written for a taunt is never less than what the caster already holds on that enemy.
A taunt may create a row where there was none and may raise an existing row, but it may never subtract from one.
A taunt whose figure equals what the caster already holds writes that same value back instead: a caster that already leads the eligible field is left exactly where it was by its own cast.
The standing the figure is measured against is the caster's `threat`, not the `damageThreat` half that sets the figure for everyone else: a taunt may not undo what an earlier taunt earned the caster, even though it earned no damage.
The only downward write to an `enemy_threat` row remains the wholesale delete when the enemy dies or resets.

**Rationale**
The taunt is the tank's own tool, so a tank that taunted and lost standing would be punished for using the ability it is built around.
It also keeps the ledger's growth invariant true for every writer: a second writer that could lower a row would break the rule the re-target comparison depends on, which is that a row records what the fight has produced so far.
Making the written figure a maximum rather than an absolute assignment is what buys both at once — the formula cannot read below the standing it is measured against.

**Verification Description**
`spacetimedb/src/rules/enemyAi.test.ts` asserts the figure returned for a taunt is greater than or equal to the caster's own standing in every enumerated case, including the caster already holding the greatest threat, a tie, an empty ledger and an all-negative ledger, as well as cases where the highest row belongs to a dead, out-of-reach or out-of-zone character.
The leading-caster case asserts equality rather than a rise, which is the same maximum doing nothing.
The reducer writes that returned figure over the existing row, and the integration cast reads the row back after the taunt to show it moved upward.
The function is a maximum by construction, so a regression that inverted it fails the unit assertions first.
The half the maximum reads is covered from the same block: a caster whose standing is entirely taunt-earned, with no damage behind it, is still raised to that standing rather than down to its damage half.

## Relations

**Related**

- [SW-075](SW-075-a-taunt-sets-the-casters-threat-twenty-percent-above-the-highest-threat-never-below-its-own-standing.md) — the figure this bounds
- [CON-046](CON-046-threat-only-grows-within-an-enemys-life-and-nothing-ever-decays-it.md) — the growth invariant this keeps true for the new writer
- [SW-073](SW-073-an-enemys-threat-rows-are-cleared-when-it-dies-and-when-it-resets.md) — the only remaining downward write

## Changes

- **2026-12-26** — The figure the maximum compares against is now the
  greatest threat held by a character other than the caster who is also
  eligible to be turned on, as recorded in SW-075.
  The constraint itself is unchanged and is only sharpened: a caster that
  already leads is written back at its own standing, so a repeated cast
  neither raises it (which the old comparison did, without bound) nor lowers
  it.
  The verification description adds the cases that pin this down.

- **2026-12-26** — The figure the maximum compares against is now held
  under `TAUNT_THREAT_CEILING`, an overflow guard recorded in SW-075.
  Two casters taunting each other in turn still compounded each other's rows
  without bound, and the `f32` column eventually stored `Infinity`, so the
  figure this spec bounds had to be capped for the ledger to stay finite.
  The constraint itself is unchanged for every standing a fight can produce:
  the ceiling sits so far above any figure the game writes that the maximum
  still decides the outcome, and the bound exists only to stop the runaway
  that two taunters trading casts would otherwise build.
  The description and the verification description note the bound.

- **2026-12-27** — The bound is gone, and the description now records which
  half of a row the maximum reads.
  `TAUNT_THREAT_CEILING` was removed rather than retuned, because the runaway
  it was added for is now impossible: the figure is measured from a
  challenger's damage-earned threat, which no taunt writes, so two taunters
  trading casts settle instead of compounding.
  See SW-075 for why bounding the result could not have worked.
  The constraint itself does not move — the written figure is still a maximum
  over what the caster holds — but the maximum reads the caster's `threat`,
  not the new `damageThreat` half, and that distinction is what keeps this
  constraint true for a caster whose whole standing came from an earlier
  taunt.
