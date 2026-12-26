**Title**
Per-enemy threat lets damage dealt decide who an enemy fights

**Status**: active

**Business Value**
An enemy picks the closest living character in aggro range and then holds
that target until it dies or steps outside `deaggroRangePx`.
Damage has never influenced targeting, so the player who is actually
killing a mob has no way to make that show: a squishy damage dealer
cannot pull an enemy off the character holding it, and the character
holding it has nothing to hold.
Every other lever in a fight — position, cooldowns, resource spend —
exists, and the one number a damage dealer produces naturally is the one
number the AI ignores.
Letting damage buy attention is what makes aggro a shared responsibility
rather than a proximity accident, and it is the prerequisite for any
encounter where two characters are meant to be doing different jobs.

**Problem / Context**
`findClosestInRange` runs on the `idle` → `chasing` transition and picks
the nearest alive candidate; `SW-011` and `SW-013` then hold
`targetCharacterId` until the target dies or leaves deaggro range.
Nothing writes that column afterwards, and nothing reads damage when
choosing it.
The state machine also has more call sites than the obvious ones:
`SW-070` gave enemies their own swing cadence, so `cooldown` now both
recasts and swings, and a re-target decision has to hold across
`chasing`, `casting` and `cooldown` rather than living in one branch.
There is nowhere to keep the accumulated number either — the `enemy` row
has a single target column and no per-character state, so a ledger keyed
by (enemy, character) has to exist before any rule can be written over
it.

**Solution Approach**
Add `threatModifier` to `StatBlock` with a base of `1.0`, summed
additively by the existing `addStats` like every other stat, and weight
it per armor piece so cloth shrugs attention off and plate draws it: a
full cloth set resolves to `0.80`, a full plate set to `1.30`, and chain
is left at `1.00`.
Add a public `enemy_threat` table holding one row per (enemy, character)
pair, and grow that row by `damage × threatModifier` every time a hit
resolves against that enemy.
It is public because the ledger is read off the wire: the integration
suite asserts the exact figure a cast banked, and the threat meter this
feature exists to feed has to show a group its own standing.
Threat never decays; the only other write is a wholesale delete when the
enemy dies, enters `resetting`, or acquires a target out of `idle`,
which bounds the table by an enemy's lifespan rather than by the length
of a fight.
Re-targeting is a pure function over those rows: only holders that are
alive, in the enemy's own zone and within `deaggroRangePx` are offered
the enemy at all, and of those the highest threat wins, but only past
`1.1 ×` the held target's own threat measured from zero — the band is
what stops a 500 ms tick from swapping targets back and forth forever.
Acquisition stays proximity-based — `idle` still takes the closest
character in range — and now clears the ledger as it does so, so the new
rule decides who an engaged enemy turns on, never who it starts on, and
every fight begins with an empty ledger.

**Acceptance Criteria**

- Damage dealt to an enemy grows that character's threat row by the
  damage times its `threatModifier`, creating the row on first contact.
- An engaged enemy switches target only when the challenger's threat
  strictly exceeds the held target's threat times `1.1`, asserted on
  both sides of the band and at the boundary itself, with a negative
  held threat measured from zero so the comparison cannot run backwards.
- A held target with no threat row counts as zero threat, so the first
  character to damage a proximity-acquired target takes it.
- A challenger wins the enemy only if it is alive, in the enemy's own
  zone and within `deaggroRangePx`, asserted once per condition and at
  the range boundary itself.
- Threat rows for an enemy are gone when it dies, when it enters
  `resetting`, and when it acquires a target out of `idle`.
- The integration suite casts at an enemy, reads the row that cast
  created, and kills that same enemy to assert the rows are gone.
- `findClosestInRange` still owns the `idle` → `chasing` transition, and
  `SW-010` and `SW-011` pass unedited.
- A full cloth set, a full chain set and a full plate set resolve to
  effective `threatModifier` values of `0.80`, `1.00` and `1.30`.

**Out of scope**

- Threat decay, taunts, and any explicit aggro-modifying ability.
  Threat is accumulated and cleared, never bled off.
- Rendering threat in the client.
  The table is readable, but no HUD element reads it here.
- Row-level security on the ledger.
  It is world-readable, as `item_instance` and `equipped_item` already
  are, and owes the same filtering for the same reason; the HUD story that
  first shows threat to a player is where that belongs.
- Purging a character's rows when that character dies or logs out.
  Rows are bounded by the enemy's life, which is the bound this story
  needs.
- Changing how a fight starts.
  Acquisition stays proximity-based.

## Relations

**Realizes**

- [SYS-003](../specs/SYS-003-enemies-aggro-chase-and-attack-under-server-authority.md) — the server-authority half that makes threat server-held
- [SW-071](../specs/SW-071-damage-dealt-to-an-enemy-accumulates-threat-scaled-by-the-attackers-threat-modifier.md)
- [SW-072](../specs/SW-072-an-engaged-enemy-switches-target-only-when-a-challenger-beats-the-held-targets-threat-by-ten-percent.md)
- [SW-073](../specs/SW-073-an-enemys-threat-rows-are-cleared-when-it-dies-and-when-it-resets.md)
- [CON-046](../specs/CON-046-threat-only-grows-within-an-enemys-life-and-nothing-ever-decays-it.md)
- [CON-047](../specs/CON-047-acquisition-stays-proximity-based-because-threat-retargets-a-fight-and-never-starts-one.md)

**Related**

- [SW-010](../specs/SW-010-idle-enemy-aggroes-onto-closest-character-in-range.md) — acquisition, which this story does not touch
- [SW-011](../specs/SW-011-chasing-enemy-attacks-resets-or-closes-distance.md) — the chasing behaviour the re-target decision sits inside
- [SW-070](../specs/SW-070-an-enemy-in-reach-swings-at-its-own-target-on-its-own-cadence.md) — the swing cadence that added a third call site
- [ARCH-004](../specs/ARCH-004-enemy-tick-is-one-scheduled-reducer-driving-a-five-state-machine.md) — the machine the decision is called from
