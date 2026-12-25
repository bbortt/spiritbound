**Title**
A bare weapon swing (hand slot -1) substitutes weaponDamage and the equipped weapon's school/geometry for a card

**Lens**: SW

**Status**: active

**Description**
`damageEnemy` treats a hand slot index of `-1` as a bare weapon swing
(right-click basic attack, no card cast): `cardBasePower` becomes the attacker's
effective `weaponDamage` stat (0 if unarmed), `cardSchool` becomes the
equipped main-hand weapon's `weaponSchool` (defaulting to `physical` if
bare-handed), and `cardBaseShape` becomes the weapon's `geometryShape`
(defaulting to `cone` if bare-handed) — `weaponWidth`/`weaponRange`
likewise default to `0.4`/`150` when unarmed.
The result is fed through
the identical `resolveHit` pipeline (`SW-007`) as a real card cast;
there is no second damage-resolution path.

The client confirms the swing's geometry from the same weapon.
Its reach is the weapon's `geometryRange` and its shape is the weapon's `geometryShape`, bare-handed `150` and `cone`.
The angle is not the weapon's: with no card to define the area, the shape selects it from the table in
[SW-064](SW-064-cast-geometry-is-derived-from-the-cards-shape-not-stored-per-card.md),
so a `cone` weapon swings that table's cone, a `circle` weapon is distance-only, and the same hit test runs as for a card cast.
The telegraph draws the shape that was tested.

`geometryWidth` is deliberately **not** consumed, by either side.
It already carries a balance meaning —
the `> 1.0` threshold in [CON-013](CON-013-a-wide-main-hand-weapon-caps-its-total-damage-stats-at-twenty.md) —
and the model is that spells define the area while weapons define the reach.
`resolveHit` copies `weaponWidth` and `weaponRange` into `effectiveWidth` and `effectiveRange`,
and no caller reads either, so weapon geometry bends nothing server-side.
Whether a weapon may ever bend a card's width is a separate decision this spec does not make.

**Rationale**
`resolveHit` never otherwise reads `weaponDamage` (card casts scale off
`physicalAttack`/`magicAttack` only, per `docs/GAME_DESIGN.md`'s stat
table) — without this substitution `weaponDamage` would be a dead stat on
every weapon in `equipment.json`.
Reusing `resolveHit` rather than adding
a parallel formula keeps the "server is sole damage authority" boundary
(`ARCH-003`) to one code path.

**Verification Description**
A test constructs the `resolveHit` input the way `damageEnemy` does for
hand slot `-1`, asserting `cardBasePower` comes from
`attackerStats.weaponDamage` and `cardSchool`/`cardBaseShape` come from the
equipped weapon's definition — and that a bare-handed attacker (no
main-hand item) falls back to `physical`/`cone`/`0.4`/`150`.

A further unit test over the pure client mapping asserts that each shipped weapon yields its own shape and `geometryRange` with the angle taken from the shape table,
that two weapons differing only in `geometryWidth` yield identical geometry,
that a bare-handed character yields `cone` at `150`,
and that a target just inside the weapon's reach connects through `shapeHitsCircle` while one just beyond it does not.

## Relations

**Realizes**

- [SYS-002](SYS-002-server-resolves-damage-client-only-confirms-geometry.md)

**Related**

- [SW-007](SW-007-resolve-hit-combines-scaling-mitigation-and-crit-into-one-damage-number.md)
- [SW-064](SW-064-cast-geometry-is-derived-from-the-cards-shape-not-stored-per-card.md)
- [CON-013](CON-013-a-wide-main-hand-weapon-caps-its-total-damage-stats-at-twenty.md)

## Changes

- **2026-12-25** — `weaponSchool`'s only remaining job is the one this spec gives it: the school a bare swing deals.
  It used to do a second, unrelated one — gating `resolveHit`'s attack bonus on matching the card's school — which [SW-069](SW-069-a-weapon-scales-each-school-by-its-own-affinity-not-by-a-school-match.md) replaced with a per-weapon affinity.
  `HitInput` no longer carries the field at all, because the caller settles it into `cardSchool` before resolution and nothing downstream reads it.
  The substitution this spec pins is unchanged.

- **2026-12-20** — The bare-swing sentinel moved from `cardDefId === 0` to a hand slot index of `-1`, in the title, the description and the verification.
  `damageEnemy` no longer takes a card definition id at all: it takes the hand slot to cast from and derives the card itself, so that a card the caller has not equipped cannot be named.
  That removed the field `0` was a sentinel in, so the sentinel moved with it.
  The substitution this spec pins — `weaponDamage` for base power, the weapon's school and geometry, the same `resolveHit` pipeline — is unchanged; only the argument that selects it has.

- **2026-12-24** — The client's basic attack confirms with the equipped weapon's shape and reach instead of a fixed 15° cone at 280.
  The server-side substitution this spec pins is unchanged; the description now also states what the client confirms against and that `geometryWidth` is unread.
