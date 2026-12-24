**Title**
Cast geometry is derived from the card's shape through one table, not stored per card

**Lens**: SW

**Status**: active

**Description**
A card's cast range and half-angle come from its `shape` — one entry per
`ShapeType` — and not from columns on the card.
`arc` resolves to a wider angle than `cone`, and `line` to a narrow one;
all three feed the existing `coneHitsCircle`, which already takes a
half-angle and already clamps the body-widened result to π.

`circle` does **not** go through the angle test.
It short-circuits to a
distance check — `dist <= range + targetRadius` — because a half-angle
of π does not reliably mean "every bearing": `Math.cos(Math.PI)` is
exactly `-1`, while the dot product for a target directly behind the
caster lands on `-1.0000000000000002` for a measurable share of
bearings, so `dot >= cos(widened)` fails.
Measured against the shipped
function at range 200 and a 24 px body, a π-angle circle misses a
directly-behind target on **107 of 2000 bearings**.
A player whose
point-blank AoE silently whiffs one cast in twenty would be debugging
that for a week.
No new hit-test function is introduced beyond that one
comparison.

The table, anchored on Ember Strike's shipped cone (range 320,
half-angle 30°), trades reach against width in one direction:

```text
line:   range 460, half-angle  10°
cone:   range 320, half-angle  30°
arc:    range 260, half-angle  75°
circle: range 220, distance-only  (no angle; every bearing in range)
```

These are a first pass, not playtested: they are the shape's _geometry_
only, and the damage trade between a wide and a narrow card stays in
`basePower`, where `docs/BALANCE.md` already governs it.

**Rationale**
`shape` has been a column on every card definition since the content
pipeline shipped and has never affected anything: `resolveHit`
destructures `cardBaseShape` and never reads it, and the client's only
geometry is a cone.
The widening to fifteen cards added ten actives and two passives, and
**all ten new actives** declare `line`, `arc` or `circle`, so without
this every one of them hit-tests as a cone and the shape field keeps
meaning nothing.

A shape table is chosen over per-card `range`/`halfAngle` columns
because shape is already the vocabulary the content, the schema and the
site all speak, and four numbers in one place are tunable without
touching fifteen card entries or a migration.
It is chosen over four
separate hit tests because the shipped cone function already covers
three of the four shapes at different angles, so the alternative would
be two more implementations of one formula; `circle`'s distance check is
the single exception, and it is one comparison rather than a fourth
implementation.

The server does not consult shape: per
[ARCH-003](ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md)
the client confirms the geometric connection, so the shape table lives
client-side and a modified client's reach is the accepted exposure that
spec already documents.
What the client cannot do, after
[SW-062](SW-062-damage-enemy-identifies-the-card-by-the-callers-own-hand-slot.md),
is claim a different card's power for the hit it reports.

**Verification Description**
A unit test asserts the table resolves each of the four `ShapeType`
values, and that a `circle` card connects with a target directly behind
the caster within range while a `cone` card with the same arguments does
not.
The circle case is asserted over a **sweep of bearings**, not one,
since the defect it guards against is bearing-dependent: a single
straight-behind sample passes against the π-angle implementation this
spec rejects.

## Relations

**Realizes**

- [SYS-007](SYS-007-the-hand-is-a-spirit-level-gated-card-loadout.md)

**Related**

- [ARCH-003](ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md)
- [CON-009](CON-009-main-hand-items-require-full-weapon-geometry-everything-else-forbids-it.md)
- [SW-063](SW-063-one-cast-controller-per-active-hand-slot-built-from-the-equipped-rows.md)

## Changes

- **2026-12-24** — Set active: implementation of STR-018 began.
  The spec is authored, reviewed and approved, so it now generates a
  traceable for the code written in this increment to anchor against.
