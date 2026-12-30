**Title**
The client builds one cast controller per active hand slot from the subscribed equipped-card rows, and rebuilds them when the hand changes

**Lens**: SW

**Status**: active

**Description**
`GameScene` holds a cast controller per occupied active hand slot rather
than a single named one.
Each is built from the character's own
`equipped_card` rows, bounded by the spirit-gated active cap from
[SW-027](SW-027-hand-slot-caps-grow-with-spirit-level-independently-for-active-and-passive.md),
and takes its cooldown, MP cost and display name from the
`card_definition` the slot resolves to, plus its range and half-angle
from that definition's `shape` per
[SW-064](SW-064-cast-geometry-is-derived-from-the-cards-shape-not-stored-per-card.md).
A descriptor that omitted the geometry would leave the shape table
wired to nothing.
The descriptor also carries that definition's damage school, which
[SW-078](SW-078-an-action-animation-outranks-walking-and-faces-the-aim.md)
turns into the animation the doll plays.
It also carries the card's slug, which finds the card's effect, and the colour of the card's theme per
[SW-087](SW-087-a-cast-looks-like-its-cards-theme-not-its-shape.md).

The set is rebuilt whenever an `equipped_card` row for the local
character is inserted, updated or deleted, **and** whenever a
`card_definition` or `card_instance` row a slot resolves through
arrives.
Subscriptions do not deliver in dependency order: the scene's
single controller today carries
`cooldown: 1200 // default until card_definition row arrives`, and
building one per slot without rebuilding on definition arrival
reproduces that placeholder once per slot instead of once.

An empty slot binds no key and renders as an empty outline.
No
card slug, name or numeric parameter appears as a literal in the scene.

Slot index `n` binds to key `n + 1` for `n` in `0..8`, and slot index
`9` binds to key `0` — the number row as it reads on a keyboard, and
the slot `CollectionPanel` already labels "10".
The cap only reaches 10
at spirit level 40 (`active: min(10, 2 + floor(level * 0.2))`), so
through the alpha's spirit range the bound set is keys `1` to `4`; the
tenth binding is pinned here so it never has to be decided twice.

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
slot, keyed by slot index, carrying the cooldown, MP cost, range,
half-angle, damage school, slug and theme colour of the right definition, and that an empty
slot yields none.
A further case asserts that a row set whose `card_definition` has not
yet arrived yields no descriptor for that slot rather than one holding
a placeholder cooldown.
Scene wiring is
reviewed, not unit-tested, per `005-testing-contract.md` §2's Phaser
exclusion.

## Relations

**Realizes**

- [SYS-007](SYS-007-the-hand-is-a-spirit-level-gated-card-loadout.md)

**Related**

- [SW-027](SW-027-hand-slot-caps-grow-with-spirit-level-independently-for-active-and-passive.md)
- [SW-028](SW-028-equip-card-enforces-level-gate-and-hand-slot-cap-replacing-only-the-exact-slot.md)
- [SW-062](SW-062-damage-enemy-identifies-the-card-by-the-callers-own-hand-slot.md)
- [SW-064](SW-064-cast-geometry-is-derived-from-the-cards-shape-not-stored-per-card.md)

## Changes

- **2026-12-30** — The descriptor gained `slug`, and its colour now comes from the card's theme instead of its shape.
  Both are what a cast needs to look like its card.
- **2026-12-27** — The descriptor gained the definition's damage school
  as `school`, which SW-078 reads to pick the doll's animation.
- **2026-12-24** — Set active: implementation of STR-018 began.
  The spec is authored, reviewed and approved, so it now generates a
  traceable for the code written in this increment to anchor against.
