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

## Relations

**Realizes**

- [SYS-002](SYS-002-server-resolves-damage-client-only-confirms-geometry.md)

**Related**

- [SW-007](SW-007-resolve-hit-combines-scaling-mitigation-and-crit-into-one-damage-number.md)

## Changes

- **2026-12-20** — The bare-swing sentinel moved from `cardDefId === 0` to a hand slot index of `-1`, in the title, the description and the verification.
  `damageEnemy` no longer takes a card definition id at all: it takes the hand slot to cast from and derives the card itself, so that a card the caller has not equipped cannot be named.
  That removed the field `0` was a sentinel in, so the sentinel moved with it.
  The substitution this spec pins — `weaponDamage` for base power, the weapon's school and geometry, the same `resolveHit` pipeline — is unchanged; only the argument that selects it has.
