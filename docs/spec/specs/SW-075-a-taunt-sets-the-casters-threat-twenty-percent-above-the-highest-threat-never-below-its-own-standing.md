**Title**
A taunt sets the caster's threat twenty percent above the highest threat on that enemy, never below its own standing

**Lens**: SW

**Status**: active

**Description**
A cast whose card declares `taunt` writes one figure into the caster's own `enemy_threat` row for that enemy and deals no damage.
The figure is the greatest threat any character currently holds on that enemy multiplied by `TAUNT_THREAT_MULTIPLIER` (`1.2`), or the caster's own current threat on that enemy if that is larger.
A ledger with no rows counts as a greatest threat of zero, and a ledger whose rows are all negative counts as zero too — the same zero the re-target band measures its held target from.
The calculation is a pure function in `spacetimedb/src/rules/enemyAi.ts`, beside the other threat rules: it takes the enemy's rows and the caster's id and returns the number, and the reducer writes that number, inserting the caster's row if it does not exist yet.
The cast writes threat only.
It never touches the enemy's target column; the existing re-target decision reads the ledger on the next `enemyTick`, within 500 ms, and takes the taunter if the figure clears the band.

**Rationale**
`1.2` clears the `1.1` re-target band decisively — a taunt that landed inside the band would be a threat write the next tick could decline — while remaining a ratio, so it behaves the same whether the fight has produced fifty threat or five thousand.
Taking the greater of that figure and the caster's own current threat means a taunt can never cost the taunter standing: a tank already holding the enemy keeps the lead it earned, and a tank that was behind moves ahead rather than being reset to a formula that could read lower than what it had.
Measuring the greatest threat from zero matches the band's own clamp, so a ledger entirely in the red reads as zero rather than as a negative the multiplier would make smaller.
Writing threat instead of forcing the target is deliberate.
A forced write would hand over an enemy the taunter may not be eligible to hold — outside the enemy's zone, or beyond `deaggroRangePx` — and the next tick's eligibility rule would undo it, or deaggro an enemy that had just been handed over.
Letting the ordinary re-target decision do the taking keeps the zone and reach rules the threat branch established in force for taunts exactly as for damage.

**Verification Description**
`spacetimedb/src/rules/enemyAi.test.ts` unit-tests the pure function against fixed rows: an empty ledger, the caster already holding the greatest threat, another character holding it, a tie for the greatest, a caster with no row at all, and a ledger whose rows are all negative.
Each case asserts the exact figure, and every case asserts the figure is never below the caster's own standing.
`spacetimedb/integration/cast.integration.test.ts` casts the shipped taunt card at an enemy that already carries the caster's damage-derived threat and asserts the row holds exactly `1.2` times that threat.
The branch that skips damage resolution is asserted from the same cast, by the enemy's HP not moving.

## Relations

**Realizes**

- [SYS-003](SYS-003-enemies-aggro-chase-and-attack-under-server-authority.md)

**Related**

- [SW-071](SW-071-damage-dealt-to-an-enemy-accumulates-threat-scaled-by-the-attackers-threat-modifier.md) — the write a taunt sits beside in the same ledger
- [SW-072](SW-072-an-engaged-enemy-switches-target-only-when-a-challenger-beats-the-held-targets-threat-by-ten-percent.md) — the band the figure has to clear, and the decision that does the taking
- [SW-074](SW-074-the-effectkind-discriminator-decides-what-a-cast-does-and-absent-means-damage.md) — the branch that routes a cast here
- [CON-046](CON-046-threat-only-grows-within-an-enemys-life-and-nothing-ever-decays-it.md)
- [CON-048](CON-048-a-taunt-never-lowers-its-casters-threat.md)
