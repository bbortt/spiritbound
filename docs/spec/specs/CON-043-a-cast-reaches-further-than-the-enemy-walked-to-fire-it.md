**Title**
A cast reaches further than the enemy walked to fire it

**Lens**: CON

**Status**: active

**Description**
`enemies.castRadiusRatio` must be strictly greater than 1.0.
The radius a telegraphed cast damages within is the enemy's approach distance
(`enemies.attackRangePx`) multiplied by it, so the ratio is what guarantees the
circle is wider than the spot the enemy stopped at.

At a ratio of exactly 1.0 the two coincide, and a character standing where the
enemy came to meet them leaves the telegraph by moving a single pixel — then
steps back in, for every cast, forever.
Below 1.0 the enemy walks to a distance outside its own attack.

**Rationale**
A telegraph is a choice: stand in it and trade the damage for your own uptime,
or leave it and give up position.
The choice only exists if leaving costs something.
When the circle ends exactly where the enemy stopped, leaving it costs nothing —
the character is still inside their own weapon's reach, so they keep attacking
while taking none of it, and the telegraph stops being a mechanic.

The bound sits on a ratio rather than on a second pixel count because both
numbers are then impossible to drift apart: the one case this invariant exists
to prevent is the approach distance and the cast radius silently becoming the
same number, which is how they were first written (220 on the enemy row against
180 in the config, neither aware of the other).

Expressing the radius as a multiple is a holding position, not the model.
A cast's area belongs to the ability, the way a player card's shape defines its
own, and an approach distance belongs to the enemy's archetype.
`docs/GAME_DESIGN.md` carries that split; until it lands, the ratio keeps the
two from collapsing into one.

**Verification Description**
`content/validateConfig.ts` rejects any `castRadiusRatio` at or below 1.0 with a
message naming the bound, and `content/config.test.ts` asserts both that the
shipped value clears it and that a value of exactly 1.0 is refused.

## Relations

**Related**

- [CON-034](CON-034-a-telegraphed-cast-never-hits-softer-than-a-melee-swing.md) — the other bound that keeps the telegraph worth dodging
- [CON-042](CON-042-an-enemy-stops-inside-the-reach-of-the-shortest-weapon.md) — the other end of the approach distance
- [SW-012](SW-012-telegraphed-cast-fires-once-after-its-duration-hitting-everyone-in-range.md) — the cast whose radius this bounds
