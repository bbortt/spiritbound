**Title**
A weapon's off-school affinity stays under its on-school one

**Lens**: CON

**Status**: active

**Description**
`combat.offSchoolAffinity` must be at least zero and strictly below `1.0`, and
a main-hand item's `physicalAffinity` / `magicAffinity`, when declared, must
each fall in `0.0`–`1.0` inclusive.

Zero is allowed at both ends: an operator may set the default to zero and
restore the old all-or-nothing behaviour, and an item may declare a school it
carries none of.
What is refused is an affinity above one — a weapon that multiplies an attack
stat rather than passing a share of it — and an off-school default at or above
one, which would make every weapon equally good at every school and delete the
choice the parameter exists to create.

Where both sides of a weapon's pair are declared, the off-school one must not
exceed the on-school one.
A weapon that passes more of the school it is not made of than the one it is
has the wrong `weaponSchool`, not an interesting design — that field is what
names the weapon's stronger side, and a sword scaling magic above physical is a
wand with a blade painted on.
The case is only checkable when both are declared: with one declared the other
is a derived `1.0`, which nothing admissible can exceed.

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

The off-school bound is strict where the item bound is not because the default
applies to every weapon that says nothing.
At `1.0` it would not be a default any more, it would be the abolition of the
rule; an item choosing to be unusual is exactly what the field is for.

**Verification Description**
`content/validateConfig.ts` refuses an `offSchoolAffinity` below zero or at or
above one, with a message naming the bound.
`content/validateEquipment.ts` refuses a declared affinity outside `0.0`–`1.0`,
and a declared pair whose off-school side exceeds its on-school one.
`content/config.test.ts` and `content/equipment.test.ts` assert all of it,
including that the shipped values clear the bounds, that `1.0` is accepted on an
item while being refused as the default, and that a physical weapon declaring
more magic affinity than physical is refused with a message pointing at
`weaponSchool`.

## Relations

**Related**

- [SW-069](SW-069-a-weapon-scales-each-school-by-its-own-affinity-not-by-a-school-match.md) — the rule this bounds
- [CON-013](CON-013-a-wide-main-hand-weapon-caps-its-total-damage-stats-at-twenty.md) — the stat budget an exceptional weapon still has to pay from
