**Title**
damageEnemy identifies the cast card by the caller's own hand slot, never by a client-supplied definition id

**Lens**: SW

**Status**: planned

**Description**
`damageEnemy` takes a hand slot index, not a `cardDefId`.
For a slot
index `>= 0` the reducer reads the caller's own `equipped_card` row at
`(slotType: active, slotIndex)`, follows `cardInstanceId` to the
`card_instance`, and takes `basePower`, `scalingSchool` and `baseShape`
from the `card_definition` that instance points at.
A slot index of
`-1` is the bare weapon swing and keeps
[SW-008](SW-008-bare-weapon-swing-substitutes-weapon-stats-for-a-card.md)'s
behaviour unchanged.
The reducer accepts no argument that can name a
card definition directly.

**Rationale**
Today the client sends the definition id and the server trusts it, so a
modified client can resolve a hit with any card in the database —
including one it does not own, has not equipped, and whose level gate it
fails — and `basePower` is what sets the damage.
That makes the client
the author of its own damage, which
[SYS-002](SYS-002-server-resolves-damage-client-only-confirms-geometry.md)
exists to forbid, and leaves
[SW-028](SW-028-equip-card-enforces-level-gate-and-hand-slot-cap-replacing-only-the-exact-slot.md)'s
equip gate enforced at equip time and nowhere else.

Deriving the card from the slot is chosen over validating the supplied
id because it removes the field rather than guarding it: there is no
argument left whose forgery has to be caught, so no future caller can
reintroduce the hole by skipping a check.
It also costs less at
runtime — the `by_character` index lookup replaces a definition lookup,
rather than adding to it.

This does not weaken
[ARCH-003](ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md):
the client still confirms the geometric connection and the server still
resolves what it is worth.
The client simply stops being the one that
says which card connected.

**Verification Description**
An integration test equips a known card into active slot 0, calls
`damageEnemy` with that slot, and asserts the enemy's HP falls by the
amount `resolveHit` yields for that card's `basePower` — proving the
path is reachable from a reducer.
A second integration case calls
`damageEnemy` with slot 0 while nothing is equipped there and asserts
the call is rejected and HP is unchanged.
A unit test over the
slot-to-definition resolution asserts it returns the weapon profile for
`-1` and the equipped card's profile otherwise.

## Relations

**Realizes**

- [SYS-002](SYS-002-server-resolves-damage-client-only-confirms-geometry.md)

**Related**

- [ARCH-003](ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md)
- [SW-008](SW-008-bare-weapon-swing-substitutes-weapon-stats-for-a-card.md)
- [SW-028](SW-028-equip-card-enforces-level-gate-and-hand-slot-cap-replacing-only-the-exact-slot.md)
- [CON-TMP-001](CON-TMP-001-a-cast-from-an-unequipped-hand-slot-is-rejected-not-ignored.md)
