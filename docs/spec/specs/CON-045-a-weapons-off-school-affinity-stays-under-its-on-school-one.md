**Title**
A weapon's off-school affinity stays under its on-school one

**Lens**: CON

**Status**: active

**Description**
`combat.bareHandedMagicAffinity` must be at least zero and strictly below
`1.0`, and a main-hand item's `physicalAffinity` and `magicAffinity` — both
required — must each fall in `0.0`–`1.0` inclusive.

Zero is allowed at both ends: an operator may decide bare hands cast nothing,
and an item may declare a school it carries none of.
What is refused is an affinity above one — a weapon that multiplies an attack
stat rather than passing a share of it — and a bare-handed figure at or above
one, which would scale spells better than every traditional weapon and make
empty hands the best main-hand a caster could hold.

The off-school side of a weapon's pair must not exceed the on-school side.
A weapon that passes more of the school it is not made of than the one it is
has the wrong `weaponSchool`, not an interesting design — that field is what
names the weapon's stronger side, and a sword scaling magic above physical is a
wand with a blade painted on.
A weapon may legitimately declare `1.0` for both.
That is an exceptional item, not a broken one — equally good at everything, and
expensive for it.

**Rationale**
Affinity is a share of a stat the attacker already has, so one is its natural
ceiling: above it the weapon is not routing the character's power but inventing
some, and every balance number derived from `physicalAttack` or `magicAttack`
silently stops holding.
It would also reopen the thing the affinity replaced from the other side — a
weapon that is strictly better than the on-school one at its own school.

The bare-handed bound is strict where the item bound is not because an empty
hand is not a design choice an author made — it is the floor every weapon is
measured against. An item choosing to be unusual is exactly what the fields are
for.

**Verification Description**
`content/validateConfig.ts` refuses a `bareHandedMagicAffinity` below zero or at
or above one, with a message naming the bound.
`content/validateEquipment.ts` refuses an affinity outside `0.0`–`1.0`, a
`main_hand` item missing either one, and a pair whose off-school side exceeds
its on-school one.
`content/config.test.ts` and `content/equipment.test.ts` assert all of it,
including that the shipped values clear the bounds, that `1.0` is accepted on an
item while being refused as the bare-handed figure, and that a physical weapon
declaring more magic affinity than physical is refused with a message pointing
at `weaponSchool`.

## Relations

**Related**

- [SW-069](SW-069-a-weapon-scales-each-school-by-its-own-affinity-not-by-a-school-match.md) — the rule this bounds
- [CON-013](CON-013-a-wide-main-hand-weapon-caps-its-total-damage-stats-at-twenty.md) — the stat budget an exceptional weapon still has to pay from
