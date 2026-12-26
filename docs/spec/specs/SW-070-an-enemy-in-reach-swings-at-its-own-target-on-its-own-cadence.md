**Title**
An enemy in reach swings at its own target on its own cadence

**Lens**: SW

**Status**: active

**Description**
An enemy whose cast is on cooldown and whose target is still in reach swings at
that target: `enemy.damagePerHit` to the character named by
`targetCharacterId`, and nobody else.

The swing is untelegraphed and cannot miss.
It runs on `config.enemies.basicAttackSeconds`, stamped on
`enemy.lastBasicAttackAt`, independently of the cast's own timer.
An unset swing clock reads as ready rather than as owing a cadence that never
started.
The first thing a freshly arrived enemy does is still the telegraph, because
the cast's own unset clock reports ready as well; the swing follows during the
recovery window.

The swing is single-target by construction, not by a radius that happens to
contain one character: it reads `targetCharacterId` and resolves against that
row. A second character standing on the same tile takes nothing.

Reaching the target no longer enters `casting` directly.
A chasing enemy that arrives in reach enters `cooldown`, which decides between
recasting and waiting from the cast's own timer — and swings while it waits.
"Never attacked" now reads as cast-ready rather than as waiting, because that
is the state a freshly arrived enemy is in.

**Rationale**
An enemy had one attack: a telegraphed cast on a fixed timer that damaged every
character in a radius.
Between casts it did nothing, so a fight was a metronome — dodge, wait, dodge,
wait — and a group of five all took the same slam at the same moment, every
time.

The swing is the baseline the rest of a fight is built on: the damage that
happens while nothing special is happening, and the damage a tank is there to
be taking.
It is locked rather than aimed because an enemy that could miss makes tanking a
dice roll rather than a position, and single-target because an AoE auto-attack
makes holding the enemy's attention worth nothing.

It cost no new balance work: `damagePerHit` was already a column,
`config.enemies.baseDamage` already its archetype dial, and
`computeEnemyStats` already scaled it by level and rarity against a cast that
`CON-034` keeps harder than a swing. All of it was unread.

Routing arrival through `cooldown` also closes a bug rather than adding a
branch. Entering `casting` on arrival consulted no timer, so a character who
stepped out of the telegraph and back sent the enemy
`cooldown → reengage → chasing → casting` with its cooldown never checked — the
cast then landing on its 1.8s duration instead of its 3s timer. Kiting made the
enemy cast faster.

**Verification Description**
Unit tests over `decideBasicAttack`: swings when never swung, waits inside the
cadence, swings on and past it.
Unit tests over `decideCooldown` for the changed null case, asserting cast-ready
rather than waiting.

An integration test against a live module: a character held in reach of one
enemy takes more damage in a five-second window than a single cast could deal,
and a second character standing inside the cast radius but further out takes
strictly less than the one being held.

The cooldown-refund fix has no automated cover. Measuring it means timing cast
intervals while kiting, which is the shape of test this suite has already been
burned by — it is argued from the state machine instead: arrival no longer
enters `casting`, and the only transition that does now reads the timer.

## Relations

**Realizes**

- [SYS-003](SYS-003-enemies-aggro-chase-and-attack-under-server-authority.md)

**Related**

- [SW-011](SW-011-chasing-enemy-attacks-resets-or-closes-distance.md) — the arrival this re-routes
- [SW-013](SW-013-cooldown-recasts-on-timer-or-re-engages-if-target-moved-out-of-range.md) — the state that now also swings
- [CON-034](CON-034-a-telegraphed-cast-never-hits-softer-than-a-melee-swing.md) — why the swing is the smaller number
- [SW-039](SW-039-compute-enemy-stats-scales-hp-and-damage-by-level-and-rarity-multiplier.md) — where `damagePerHit` comes from
