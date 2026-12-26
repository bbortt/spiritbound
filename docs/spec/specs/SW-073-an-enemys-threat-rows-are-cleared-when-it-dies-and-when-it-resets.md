**Title**
An enemy's threat rows are cleared when it dies and when it resets

**Lens**: SW

**Status**: active

**Description**
Every `enemy_threat` row belonging to an enemy is deleted at the two
moments that enemy stops being a combatant: when its HP reaches zero,
and when it enters the `resetting` state.
The `resetting` entry points covered are all three that exist — target
lost from `chasing`, deaggro from `chasing`, and target lost from
`cooldown`.
The delete is by enemy, not by character, so a reset wipes the whole
ledger at once rather than draining it row by row.

**Rationale**
Threat has no decay, so without this the table would grow for as long as
the module runs and every dead enemy would leave a permanent record
nobody reads.
Clearing on reset rather than only on death matters because a resetting
enemy keeps walking and can re-aggro: carrying the old ledger into the
new fight would let a character who pulled once keep the enemy through a
fight it should have forgotten.
Clearing at both moments is what makes the row set's bound the enemy's
own lifespan, which is the only bound this feature needs.

**Verification Description**
The three reset transitions and the death branch live in `enemyTick` and
the damage reducer, neither of which a unit test imports; they are
reached by the integration suite that publishes the module and drives a
fight to its end.
The unit suite covers the decision that reads the rows, which proves the
rows are consumed rather than that they are removed.

## Relations

**Realizes**

- [SYS-003](SYS-003-enemies-aggro-chase-and-attack-under-server-authority.md)

**Related**

- [SW-014](SW-014-resetting-enemy-walks-to-spawn-healing-and-can-re-aggro.md) — the state whose entry clears the ledger
- [SW-011](SW-011-chasing-enemy-attacks-resets-or-closes-distance.md) — two of the three entries into that state
- [CON-046](CON-046-threat-only-grows-within-an-enemys-life-and-nothing-ever-decays-it.md) — why deletion, rather than decay, is the only other write
