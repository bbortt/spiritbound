**Title**
An enemy stops inside the reach of the shortest weapon

**Lens**: CON

**Status**: active

**Description**
`enemies.attackRangePx` — the distance at which a chasing enemy stops closing
and begins its attack — must not exceed the shortest `geometryRange` among the
shipped `main_hand` weapons, nor the bare-handed fallback reach.

The enemy picks the distance the fight is fought at: it walks to
`attackRangePx` and stays there, striking from where it stopped.
The player picks the weapon.
If the enemy's chosen distance is longer than the weapon's reach, the character
cannot answer at all without manually closing the gap under fire, and which
weapon turns the fight one-sided is invisible from either number alone.

The reach that must clear it is the raw weapon range, not the range plus a
target's radius: the radius is a client-side hit-test tolerance, and leaning on
it would leave the invariant holding by a few pixels of interpolation slack.

**Rationale**
A weapon's reach is a tradeoff the player is meant to feel against other
weapons — the dagger gives up range for damage, the wand gives up damage for
range.
It is not supposed to decide whether the basic attack functions.
A reach shorter than the enemy's stopping distance crosses that line: the
tradeoff stops being "shorter reach" and becomes "no melee", which no amount of
stat budget on the item can compensate for.

This is the same shape of invariant as
[CON-003](CON-003-chase-speed-is-always-slower-than-player-move-speed.md)
— a relationship between two independently tunable numbers that the schema
cannot express — with one difference: both sides of this one live in
`content/`, so it is mechanically enforceable rather than advisory.

**Verification Description**
`content/config.test.ts` asserts the inequality over the shipped content: the
minimum `geometryRange` across every `main_hand` item in `equipment.json` is at
least `enemies.attackRangePx` from `config.json`.
A new short-reach weapon, or a raised enemy stopping distance, fails that test
rather than shipping a weapon that cannot reach the fight.

## Relations

**Related**

- [CON-003](CON-003-chase-speed-is-always-slower-than-player-move-speed.md) — the other invariant between two independently tuned numbers
- [SW-008](SW-008-bare-weapon-swing-substitutes-weapon-stats-for-a-card.md) — where a weapon's reach comes to matter
- [SW-011](SW-011-chasing-enemy-attacks-resets-or-closes-distance.md) — the decision that stops the enemy at that distance
