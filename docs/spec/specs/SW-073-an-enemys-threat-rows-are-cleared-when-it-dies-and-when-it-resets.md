**Title**
An enemy's threat rows are cleared when it dies and when it resets

**Lens**: SW

**Status**: active

**Description**
Every `enemy_threat` row belonging to an enemy is deleted at the three
moments that enemy stops being a combatant or begins a fresh fight:
when its HP reaches zero, when it enters the `resetting` state, and
when it acquires a target out of `idle`.
The `resetting` entry points covered are all three that exist — target
lost from `chasing`, deaggro from `chasing`, and target lost from
`cooldown`.
The `idle` → `chasing` acquisition clears the ledger for the reason a
reset does, one step earlier: rows banked while the enemy was idle
belong to a fight it already walked away from, and a fight must begin
with nobody already ahead of the character standing in front of it.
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
Clearing on acquisition closes the same hole from the other side: an
enemy that arrives `idle` with rows still on it hands the next fight to
whoever banked them last, including a character who never re-engaged.
Clearing at every one of these moments is what makes the row set's
bound the enemy's own lifespan, which is the only bound this feature
needs.

**Verification Description**
`spacetimedb/integration/cast.integration.test.ts` casts at an enemy,
asserts the row that cast wrote holds exactly the damage dealt, then
kills that same enemy and asserts no rows are left — so the delete on
death is executed rather than only anchored.
The `resetting` entries and the `idle` → `chasing` acquisition are
written inside `enemyTick`, which no test drives end to end; they are
held by review of the reducer's write sites.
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

- **2026-12-26** — The ledger is now also cleared when an enemy acquires a
  target out of `idle`, so a fight always starts empty.
  Threat banked while an enemy was idle survived into the next fight and
  could hand that fight to a character who never re-engaged, which is the
  same harm this spec already clears on reset to prevent.
  The title still names only the two original moments because the
  traceable the code anchors to is generated from it.
- **2026-12-26** — The verification description now names the integration
  test that executes the delete on death, and says plainly which of the
  three clears no test drives.
