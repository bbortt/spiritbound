**Title**
damageEnemy identifies the cast card by the caller's own hand slot, never by a client-supplied definition id

**Lens**: SW

**Status**: active

**Description**
`damageEnemy` takes a hand slot index and the list of enemy ids the cast hit, not a `cardDefId`.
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

The slot argument is therefore **signed** — `t.i32()`, where the
`cardDefId` it replaces was `t.u32()`.
Changing the reducer's signature
invalidates the generated client bindings, and no CI job builds the
client, so the regeneration is part of this spec's work, not a follow-up.

A slot may resolve to a `card_instance` that no longer exists:
`sacrificeCard` deletes the instance and never clears the
`equipped_card` row pointing at it, and the Sacrifice control is not
disabled for an equipped card.
The walk treats a missing instance, or a
missing definition behind it, exactly as it treats an empty slot — a
rejection per
[CON-039](CON-039-a-cast-from-an-unequipped-hand-slot-is-rejected-not-ignored.md),
never an unchecked dereference.
Clearing the dangling row at its source
belongs to `sacrificeCard` and is out of this story's scope; refusing to
panic on it does not.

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

It costs more per cast, not less: a `by_character` index scan filtered
in JS on `slotType`/`slotIndex` — neither is indexed — then the instance
find, then the definition find, plus the `personal_spirit` read that
[CON-039](CON-039-a-cast-from-an-unequipped-hand-slot-is-rejected-not-ignored.md)'s
cap check needs, where the client-supplied id took one primary-key find.
Four lookups against one is the price of the guarantee, and a cast is a
human-rate event, not a hot loop.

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
The walk itself is not unit-tested: it is three `ctx.db` reads, and
`005-testing-contract.md` §0 does not permit mocking those —
[CON-039](CON-039-a-cast-from-an-unequipped-hand-slot-is-rejected-not-ignored.md)'s
integration cases cover its failure branches end-to-end instead.

## Relations

**Realizes**

- [SYS-002](SYS-002-server-resolves-damage-client-only-confirms-geometry.md)

**Related**

- [ARCH-003](ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md)
- [SW-008](SW-008-bare-weapon-swing-substitutes-weapon-stats-for-a-card.md)
- [SW-028](SW-028-equip-card-enforces-level-gate-and-hand-slot-cap-replacing-only-the-exact-slot.md)
- [CON-039](CON-039-a-cast-from-an-unequipped-hand-slot-is-rejected-not-ignored.md)
- [CON-040](CON-040-a-cast-the-caller-cannot-pay-for-is-rejected-whole-and-its-mp-is-deducted-with-its-damage.md)

## Changes

- **2026-12-24** — Set active: implementation of STR-018 began.
  The spec is authored, reviewed and approved, so it now generates a
  traceable for the code written in this increment to anchor against.
- **2026-12-24** — `damageEnemy` now takes the hand slot plus a list of enemy ids (`{ handSlot, enemyIds }`) instead of one enemy id per call.
  The slot-to-card walk, the signed slot and the rejection rules described above are unchanged; only the number of enemies one call resolves changed, so that a cast is one call and its MP can be charged once
  ([CON-040](CON-040-a-cast-the-caller-cannot-pay-for-is-rejected-whole-and-its-mp-is-deducted-with-its-damage.md)).
  The generated bindings change signature again and are regenerated with this change.
