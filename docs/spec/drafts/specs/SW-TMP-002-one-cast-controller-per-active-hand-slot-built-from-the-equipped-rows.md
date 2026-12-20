**Title**
The client builds one cast controller per active hand slot from the subscribed equipped-card rows, and rebuilds them when the hand changes

**Lens**: SW

**Status**: planned

**Description**
`GameScene` holds a cast controller per occupied active hand slot rather
than a single named one.
Each is built from the character's own
`equipped_card` rows — slot index to key binding, `1` through the active
cap from
[SW-027](SW-027-hand-slot-caps-grow-with-spirit-level-independently-for-active-and-passive.md) —
and takes its cooldown, MP cost and display name from the
`card_definition` the slot resolves to.
The set is rebuilt when an
`equipped_card` row for the local character is inserted, updated or
deleted.
An empty slot binds no key and renders as an empty outline.
No
card slug, name or numeric parameter appears as a literal in the scene.

Slot index `n` binds to key `n + 1` for `n` in `0..8`, and slot index
`9` binds to key `0` — the row as it reads on a keyboard.
The cap only
reaches 10 at spirit level 40 (`active: min(10, 2 + floor(level * 0.2))`),
so through the alpha's spirit range the bound set is keys `1` to `4`;
the tenth binding is pinned here so it never has to be decided twice.

**Rationale**
The scene already has the right abstraction: `CastController` takes key,
range, half-angle, colour, cooldown, MP cost, slot position and an
`onFire` callback.
It is instantiated exactly once, for Ember Strike,
with module constants — so the ten active slots the HUD draws are nine
empty outlines and one hardcoded rectangle, and every card past the
first is uncastable however it was earned.

Driving the set from the subscribed rows rather than from a static list
is what makes the hand's own mutability work: equipping a card at a
spirit has to change what the keys do, with no reload and no second
source of truth about which card is in which slot.

**Verification Description**
A unit test over the pure slot-to-controller-descriptor mapping asserts
that a set of equipped-card rows yields one descriptor per occupied
slot, keyed by slot index, with the cooldown and MP cost of the right
definition, and that an empty slot yields none.
Scene wiring is
reviewed, not unit-tested, per `005-testing-contract.md` §2's Phaser
exclusion.

## Relations

**Realizes**

- [SYS-007](SYS-007-the-hand-is-a-spirit-level-gated-card-loadout.md)

**Related**

- [SW-027](SW-027-hand-slot-caps-grow-with-spirit-level-independently-for-active-and-passive.md)
- [SW-028](SW-028-equip-card-enforces-level-gate-and-hand-slot-cap-replacing-only-the-exact-slot.md)
- [SW-TMP-001](SW-TMP-001-damage-enemy-identifies-the-card-by-the-callers-own-hand-slot.md)
- [SW-TMP-003](SW-TMP-003-cast-geometry-is-derived-from-the-cards-shape-not-stored-per-card.md)
