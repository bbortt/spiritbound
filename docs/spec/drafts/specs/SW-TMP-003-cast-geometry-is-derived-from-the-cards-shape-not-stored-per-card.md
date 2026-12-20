**Title**
Cast geometry is derived from the card's shape through one table, not stored per card

**Lens**: SW

**Status**: planned

**Description**
A card's cast range and half-angle come from its `shape` — one entry per
`ShapeType` — and not from columns on the card.
`circle` resolves to a
full-circle half-angle, so a circle card connects with every target in
range regardless of aim; `arc` to a wider angle than `cone`; `line` to a
narrow one.
All four feed the existing `coneHitsCircle`, which already
takes a half-angle and already clamps the body-widened result to π.
No
new hit-test function is introduced.

The table, anchored on Ember Strike's shipped cone (range 320,
half-angle 30°), trades reach against width in one direction:

```text
line:   range 460, half-angle  10°
cone:   range 320, half-angle  30°
arc:    range 260, half-angle  75°
circle: range 220, half-angle 180°   (π — every target in range)
```

These are a first pass, not playtested: they are the shape's _geometry_
only, and the damage trade between a wide and a narrow card stays in
`basePower`, where `docs/BALANCE.md` already governs it.

**Rationale**
`shape` has been a column on every card definition since the content
pipeline shipped and has never affected anything: `resolveHit`
destructures `cardBaseShape` and never reads it, and the client's only
geometry is a cone.
With fifteen cards in the pool, ten of the twelve
new actives declare `line`, `arc` or `circle`, so without this every one
of them hit-tests as a cone and the shape field keeps meaning nothing.

A shape table is chosen over per-card `range`/`halfAngle` columns
because shape is already the vocabulary the content, the schema and the
site all speak, and four numbers in one place are tunable without
touching fifteen card entries or a migration.
It is chosen over four
separate hit tests because the shipped cone function is already the
general case — a half-angle of π is a circle — so the alternative would
be three more implementations of one formula.

The server does not consult shape: per
[ARCH-003](ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md)
the client confirms the geometric connection, so the shape table lives
client-side and a modified client's reach is the accepted exposure that
spec already documents.
What the client cannot do, after
[SW-TMP-001](SW-TMP-001-damage-enemy-identifies-the-card-by-the-callers-own-hand-slot.md),
is claim a different card's power for the hit it reports.

**Verification Description**
A unit test asserts the table resolves each of the four `ShapeType`
values to a half-angle, that `circle` is wide enough that
`coneHitsCircle` connects with a target directly behind the caster
within range, and that `cone` with the same arguments does not.

## Relations

**Realizes**

- [SYS-007](SYS-007-the-hand-is-a-spirit-level-gated-card-loadout.md)

**Related**

- [ARCH-003](ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md)
- [CON-009](CON-009-main-hand-items-require-full-weapon-geometry-everything-else-forbids-it.md)
- [SW-TMP-002](SW-TMP-002-one-cast-controller-per-active-hand-slot-built-from-the-equipped-rows.md)
