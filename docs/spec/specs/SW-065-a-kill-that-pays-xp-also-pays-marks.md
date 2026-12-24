**Title**
A kill that pays XP also pays marks

**Lens**: SW

**Status**: active

**Description**
When `damageEnemy`'s kill path grants XP, it grants the killer
`currency.marksPerKill` marks in the same reducer call, written to
`character.marks` on the killer's own row.
A kill that pays no XP pays no marks: the `computeKillXpReward` gate that
returns zero for a killer at or above their zone's `maxLevel`, or beyond the
level-gap falloff's zero cutoff, applies to the currency exactly as it applies
to XP.
Marks are minted only by the server, from the kill path — no reducer a client
can call creates them.

**Rationale**
Currency has to come from the activity the game already rewards, so the money
a player pushes out with them is earned by playing rather than granted by a
stipend.
Reusing XP's own eligibility keeps the two from disagreeing: a zone the
player has out-levelled pays no XP, and a zone that paid no XP but still paid
marks would be a farm no level gate could close.
The rate is a first-pass flat dial — `content/config.json`'s
`currency.marksPerKill`, documented in `docs/BALANCE.md` — rather than a
tuned curve, because nothing in the game spends marks yet and there is
therefore nothing to balance against.

**Verification Description**
A unit test in `spacetimedb/src/rules/currency.test.ts` asserts
`computeKillMarks` returns the configured base when the kill paid XP and
zero when it did not, so the gate cannot quietly disappear from the pure
rule.
An integration test in `spacetimedb/integration/cast.integration.test.ts`
spawns and kills a real enemy over HTTP and asserts the killer's
`character.marks` rose by exactly the configured base, which covers the
reducer wiring a unit test cannot reach.

## Relations

**Related**

- [SYS-005](SYS-005-killing-enemies-grants-xp-that-levels-up-the-character.md) — the kill-reward path this grant rides along with
- [SYS-009](SYS-009-server-operators-tune-balance-through-a-validated-config-file.md) — the rate is a validated config dial like the rest
- [SW-050](SW-050-xp-grant-returns-zero-at-or-above-the-zones-max-level.md) — the XP gate whose zero this grant inherits
- [STR-004](../stories/STR-004-drop-system.md) — the reward story this sits beside
