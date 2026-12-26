**Title**
A taunt sets the caster's threat twenty percent above the highest threat on that enemy, never below its own standing

**Lens**: SW

**Status**: active

**Description**
A cast whose card declares `taunt` writes one figure into the caster's own `enemy_threat` row for that enemy and deals no damage.
The figure is the greatest threat any character other than the caster holds on that enemy, counted only over characters the enemy could actually turn on — alive, in the enemy's own zone, within `deaggroRangePx` — multiplied by `TAUNT_THREAT_MULTIPLIER` (`1.2`), or the caster's own current threat on that enemy if that is larger.
The caster's own row is never part of that comparison: a taunt puts the caster above everyone else, not above itself, so re-casting it against an enemy the caster already leads writes the standing back unchanged.
A ledger with no rows, or with no row the enemy can act on, counts as a greatest threat of zero, and rows that are all negative count as zero too — the same zero the re-target band measures its held target from.
A row held by a character the enemy cannot fight — dead, departed, in another zone or beyond `deaggroRangePx` — is skipped rather than measured, so a top row no living fighter can beat cannot be multiplied into a figure that makes the enemy unwinnable.
The calculation is a pure function in `spacetimedb/src/rules/enemyAi.ts`, beside the other threat rules: it takes the enemy's rows together with what each holder is now (position, zone and liveness), the caster's id, the enemy's own stance and the tuning, and returns the number; the reducer gathers that, writes the number, and inserts the caster's row if it does not exist yet.
The cast writes threat only.
It never touches the enemy's target column; the existing re-target decision reads the ledger on the next `enemyTick`, within 500 ms, and takes the taunter if the figure clears the band.
The figure is then held under `TAUNT_THREAT_CEILING` (`1e18`), an overflow guard rather than a balance dial.
It sits so far above anything a fight can produce that no real write reaches it, and it exists only so two casters trading taunts cannot compound each other's rows to `Infinity`.

**Rationale**
`1.2` clears the `1.1` re-target band decisively — a taunt that landed inside the band would be a threat write the next tick could decline — while remaining a ratio, so it behaves the same whether the fight has produced fifty threat or five thousand.
Taking the greater of that figure and the caster's own current threat means a taunt can never cost the taunter standing: a tank already holding the enemy keeps the lead it earned, and a tank that was behind moves ahead rather than being reset to a formula that could read lower than what it had.
Keeping the caster's own row out of the comparison is what makes the first half of that literal: measured against itself, a leading tank would multiply its own threat on every cast of a card the server does not cooldown-gate, until nothing could ever take the enemy back.
Running the comparison through the same eligibility rule the re-target decision uses keeps the figure something a living fighter can answer: a dead or departed damage dealer's row records a fight that has ended, and multiplying it would hand the enemy to nobody for the rest of its life.
Measuring the greatest threat from zero matches the band's own clamp, so a ledger entirely in the red reads as zero rather than as a negative the multiplier would make smaller.
Writing threat instead of forcing the target is deliberate.
A forced write would hand over an enemy the taunter may not be eligible to hold — outside the enemy's zone, or beyond `deaggroRangePx` — and the next tick's eligibility rule would undo it, or deaggro an enemy that had just been handed over.
Letting the ordinary re-target decision do the taking keeps the zone and reach rules the threat branch established in force for taunts exactly as for damage.
Bounding the figure is an overflow guard, not a balance decision: an `f32` row driven to `Infinity` makes the re-target band's `Infinity > Infinity` comparison false forever, so the enemy's target would freeze and damage would stop mattering.

**Verification Description**
`spacetimedb/src/rules/enemyAi.test.ts` unit-tests the pure function against fixed challengers: an empty ledger, the caster already holding the greatest threat, another character holding it, a tie for the greatest, a caster with no row at all, a ledger whose rows are all negative, and a dead, out-of-reach or out-of-zone character holding the highest row.
Each case asserts the exact figure, and every case asserts the figure is never below the caster's own standing; the leading-caster case asserts the standing is left exactly where it was, and the ineligible-row cases assert the ineligible row is ignored.
`spacetimedb/integration/cast.integration.test.ts` casts the shipped taunt card at an enemy a second character has already banked threat on, and asserts the caster's row holds exactly `1.2` times that character's threat while that character's own row is untouched.
The branch that skips damage resolution is asserted from the same cast, by the enemy's HP not moving.
The ceiling is asserted directly too: a ledger already at `TAUNT_THREAT_CEILING` is written back at that same value rather than past it, a figure that would run away lands on it, and `pickThreatTarget` still compares two rows at the ceiling as finite numbers.

## Relations

**Realizes**

- [SYS-003](SYS-003-enemies-aggro-chase-and-attack-under-server-authority.md)

**Related**

- [SW-071](SW-071-damage-dealt-to-an-enemy-accumulates-threat-scaled-by-the-attackers-threat-modifier.md) — the write a taunt sits beside in the same ledger
- [SW-072](SW-072-an-engaged-enemy-switches-target-only-when-a-challenger-beats-the-held-targets-threat-by-ten-percent.md) — the band the figure has to clear, and the decision that does the taking
- [SW-074](SW-074-the-effectkind-discriminator-decides-what-a-cast-does-and-absent-means-damage.md) — the branch that routes a cast here
- [CON-046](CON-046-threat-only-grows-within-an-enemys-life-and-nothing-ever-decays-it.md)
- [CON-048](CON-048-a-taunt-never-lowers-its-casters-threat.md)

## Changes

- **2026-12-26** — The figure is now the greatest threat held by a character
  other than the caster who is also eligible to be turned on, instead of the
  greatest threat on the enemy whatever it is.
  Repeated casts were multiplying a leading caster's own threat without bound
  (100 → 120 → 144 → …) because the caster's own row was its own comparison,
  and a top row held by a dead, departed or unreachable character was
  multiplied into a number no living fighter could beat, so the enemy could
  never be won back.
  The description, the rationale and the verification description follow the
  narrowed comparison; the title and the id are unchanged, since the
  decision it names — twenty percent above the next figure, never below the
  caster's own standing — is still the one the code makes.

- **2026-12-26** — The figure is now held under `TAUNT_THREAT_CEILING`, an
  overflow guard rather than a balance dial.
  Excluding the caster stopped one taunter compounding its own threat, but
  two casters still compound each other — A writes `1.2 × B`, B writes
  `1.2 × A` — and the server enforces no card cooldown to slow that down, so
  a long enough fight drove both rows to `Infinity` in the `f32` column.
  From there the re-target comparison reads `Infinity > Infinity`, which is
  false, so the enemy's target could never change again and damage stopped
  mattering at all.
  The description, the rationale and the verification description follow the
  clamp; the title and the id are unchanged, since the decision it names —
  twenty percent above the next figure, never below the caster's own
  standing — is still the one the code makes, now bounded.
