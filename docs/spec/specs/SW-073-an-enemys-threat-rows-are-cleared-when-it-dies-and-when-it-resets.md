**Title**
An enemy's threat rows are cleared when it dies and when it resets

**Lens**: SW

**Status**: active

**Description**
Every `enemy_threat` row belonging to an enemy is deleted at the three
moments that enemy stops being a combatant: when its HP reaches zero,
when it enters the `resetting` state, and when a reset finishes and it
stands idle at its spawn point.
The `resetting` entry points covered are all three that exist — target
lost from `chasing`, deaggro from `chasing`, and target lost from
`cooldown`.
Arrival is the clear that makes the other two complete: entering
`resetting` empties what the last fight banked, but hits landing while
the enemy walks home build the ledger up again, so without it an idle
enemy would carry those rows into its next fight.
Neither way a fight _starts_ clears anything — not acquisition out of
`idle`, and not a re-aggro out of `resetting`.
By then the ledger is empty unless somebody has been attacking the enemy
where it stands, and that damage is exactly what the fight should be
decided by.
The delete is by enemy, not by character, so any of the three wipes the
whole ledger at once rather than draining it row by row.

**Rationale**
Threat has no decay, so without this the table would grow for as long as
the module runs and every dead enemy would leave a permanent record
nobody reads.
Clearing on reset rather than only on death matters because a resetting
enemy keeps walking and can re-aggro: carrying the old ledger into the
new fight would let a character who pulled once keep the enemy through a
fight it should have forgotten.
Clearing again on arrival closes the gap that leaves: a hit that lands
while the enemy walks home banks threat the reset has already cleared
past, and an idle enemy holding those rows would hand its next fight to
whoever last poked it from a distance.
Clearing when a fight _begins_ was tried and is wrong, which is worth
recording because it looks like the same idea.
The opener who hits an idle enemy hardest has usually not acquired it —
proximity picks whoever stands closest — so wiping the ledger at
acquisition discards precisely the damage that should take the enemy
back, and leaves it to be decided by the first weak hit afterwards.
Clearing at the three moments above is what makes the row set's bound
the enemy's own lifespan, which is the only bound this feature needs.

**Verification Description**
`spacetimedb/integration/cast.integration.test.ts` casts at an enemy,
asserts the row that cast wrote holds exactly the damage dealt, then
kills that same enemy and asserts no rows are left — so the delete on
death is executed rather than only anchored.
The `resetting` entries and the clear on arrival are written inside
`enemyTick`, which no test drives end to end; they are held by review of
the reducer's write sites.
The unit suite covers the decision that reads the rows, which proves the
rows are consumed rather than that they are removed.

## Relations

**Realizes**

- [SYS-003](SYS-003-enemies-aggro-chase-and-attack-under-server-authority.md)

**Related**

- [SW-014](SW-014-resetting-enemy-walks-to-spawn-healing-and-can-re-aggro.md) — the state whose entry clears the ledger
- [SW-011](SW-011-chasing-enemy-attacks-resets-or-closes-distance.md) — two of the three entries into that state
- [CON-046](CON-046-threat-only-grows-within-an-enemys-life-and-nothing-ever-decays-it.md) — why deletion, rather than decay, is the only other write

## Changes

- **2026-12-26** — The clear moved from the two fight-start transitions to
  the end of the reset, where it belongs.
  Clearing at acquisition and re-aggro was a wrong fix for a real problem:
  it stopped an idle enemy carrying stale rows, but it also wiped the
  opener's threat, because the character who hits an idle enemy hardest is
  usually not the closest one and so does not acquire it.
  Clearing when the reset _finishes_ stops the stale rows at their source
  and leaves live damage untouched; a poker who is out of reach is excluded
  by `SW-072`'s eligibility rule instead, which is where that belongs.
  The title still names only the two original moments because the
  traceable the code anchors to is generated from it.
- **2026-12-26** — The verification description now names the integration
  test that executes the delete on death, and says plainly which of the
  three clears no test drives.
