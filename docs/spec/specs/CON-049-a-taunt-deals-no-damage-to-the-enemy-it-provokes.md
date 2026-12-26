**Title**
A taunt deals no damage to the enemy it provokes

**Lens**: CON

**Status**: active

**Description**
A cast whose card declares `taunt` never changes the enemy's HP.
No damage resolution runs for it: no scaling, no mitigation, no attack roll, and no random value consumed on its behalf.
Because nothing rolls, nothing can kill — the XP, the marks and the drop rolls that follow a kill are unreachable from a taunt.
Content validation rejects a taunt card whose `basePower` is not zero, so a number that would read as damage cannot be authored and then silently ignored.

**Rationale**
`basePower` is the one place a reader — a player in the collection screen, a balancer tuning numbers — expects a card's output to be stated.
A taunt carrying a positive `basePower` would promise damage the cast never deals, and the day the field is wired through "for consistency" it would start dealing it.
Requiring zero at the content boundary makes the promise and the behaviour the same number, and makes the rejection visible to whoever authored the card rather than invisible in a fight.
Dealing no damage is also what keeps the ability a tank's tool rather than a second attack: the reward for the cast is the enemy's attention, and nothing else.

**Verification Description**
`content/cards.test.ts` rejects a synthetic taunt card with `basePower` above zero, accepts one at zero, and asserts the shipped taunt card sits at zero.
`spacetimedb/integration/cast.integration.test.ts` reads an enemy's HP before and after a taunt cast and asserts it is unchanged, while the damage-cast tests in the same file assert HP falls — inverting the branch fails one of the two.
The kill path that follows damage resolution is unreachable from a taunt, and is held by review of the reducer's branches alongside the schema rule that keeps the card's own power figure at zero.

## Relations

**Related**

- [SW-074](SW-074-the-effectkind-discriminator-decides-what-a-cast-does-and-absent-means-damage.md) — the branch this constrains
- [SW-075](SW-075-a-taunt-sets-the-casters-threat-twenty-percent-above-the-highest-threat-never-below-its-own-standing.md) — what the cast does instead
- [SYS-008](SYS-008-content-is-authored-as-json-validated-then-idempotently-seeded.md) — where the zero-power rule is enforced
