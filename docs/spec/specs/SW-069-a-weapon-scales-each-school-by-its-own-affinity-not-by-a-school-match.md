**Title**
A weapon scales each school by its own affinity, not by a school match

**Lens**: SW

**Status**: active

**Description**
`resolveHit`'s attack bonus is the attacker's whole attack stat for the card's
school, multiplied by the equipped main-hand's affinity for that school.
It is no longer gated on the weapon's school equalling the card's.

Every `main_hand` item declares both `physicalAffinity` and `magicAffinity`,
required the same way its geometry is.
Nothing is derived from `weaponSchool` and no default stands in for an item that
stayed quiet: what a weapon scales is readable in `equipment.json` beside what
it hits for, and an item that forgot to say is a validation error.

`resolveWeaponAffinities` passes an equipped weapon's pair through, and answers
the one case with nothing to read from — bare-handed — with full physical and
`combat.bareHandedMagicAffinity`.
That figure is deliberately below `1.0`: an unarmed `1.0` would scale spells
better than every traditional weapon, making empty hands the best main-hand a
caster could hold.
A weapon may still declare its way below it, because a weapon carrying none of a
school is a choice rather than the accident the unarmed figure avoids.

`weaponSchool` keeps its other job — it is the school a bare swing deals — and
`HitInput` no longer carries it, because the caller settles that into
`cardSchool` before resolution and nothing downstream gates on it.

**Rationale**
The gate said "the wrong weapon helps you less" and did "the wrong weapon
cancels your build".
`magicAttack` is aggregated across all ten equipped slots, so a character in a
full set of caster gear holding a dagger had every point of it discarded by the
main-hand's school — not reduced, zeroed.
That is a far stronger claim than the design wanted, and it was invisible,
because the number it destroyed was never the weapon's own.

The second thing it made impossible was interesting items.
A school is one enum per weapon, so "a greatsword that favours magic" could
only be expressed by declaring the sword magical, which then zeroed its physical
scaling instead and left a sword that cannot be swung.
An affinity pair is the smallest thing that can say both.
It is required rather than optional so that the exception is not a special case:
every weapon's scaling is stated outright, and an unusual one differs only in
its numbers.

A fraction is also the honest shape for the rule the design actually wants:
traditional weapons should scale spells _poorly_, not _not at all_, and a
magical weapon should be the obvious choice for a caster without being the only
legal one.

**Verification Description**
Unit tests over `resolveWeaponAffinities`: an ordinary pair passed through, a
pair that no single school could express, a declared zero kept rather than
replaced, a bare hand, and negatives clamped at both ends.
`content/equipment.test.ts` asserts a `main_hand` missing either field is
refused and that every shipped weapon declares its own.

Unit tests over `resolveHit` asserting the bonus scales rather than gates: the
same magical card and the same `magicAttack` resolve higher with a magical
weapon than with a physical one, and higher with a physical one than with none
of that stat at all — with the off-school case landing at the configured
fraction of the on-school case rather than at zero.

## Relations

**Realizes**

- [SYS-001](SYS-001-equip-gear-to-change-combat-stats.md)

**Related**

- [SW-007](SW-007-resolve-hit-combines-scaling-mitigation-and-crit-into-one-damage-number.md) — the pipeline this sits in
- [SW-008](SW-008-bare-weapon-swing-substitutes-weapon-stats-for-a-card.md) — `weaponSchool`'s remaining job
- [CON-045](CON-045-a-weapons-off-school-affinity-stays-under-its-on-school-one.md) — the bound on what a weapon may declare
