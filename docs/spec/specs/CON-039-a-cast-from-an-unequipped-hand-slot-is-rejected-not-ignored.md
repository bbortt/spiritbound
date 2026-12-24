**Title**
A cast naming a hand slot the caller has nothing equipped in is rejected, never silently ignored

**Lens**: CON

**Status**: active

**Description**
`damageEnemy` called with an active slot index the caller has no
`equipped_card` row for throws a `SenderError`.
It does not fall back to
the bare weapon swing, does not substitute another slot, and does not
return quietly having applied nothing.
A slot index outside the range
`-1 .. activeCap - 1` — where `activeCap` is the account spirit's, not
the character's — is rejected the same way, as is a slot whose
`card_instance` has been deleted out from under the `equipped_card` row.

The range check has no equip-time counterpart today: `equipCard` caps
the row **count** against
[SW-027](SW-027-hand-slot-caps-grow-with-spirit-level-independently-for-active-and-passive.md)'s
active cap and never validates `slotIndex` itself, so a card equipped at
index 7 under a cap of 4 is accepted and stays uncastable until the
spirit's cap grows past it.
`CollectionPanel` never asks for such an index: it sends the current
used-slot count as the index and refuses outright once that count has
reached the cap, so reaching that state needs a caller that bypasses the
UI — which is exactly the threat model this constraint exists for.
Rejecting the cast is correct and
sufficient here; adding the equip-time bound belongs to `equipCard` and
is named in this story's out-of-scope list rather than silently assumed.

**Rationale**
The reducer's existing misses split two ways: a dead or absent enemy
returns quietly, a cross-zone enemy throws.
An empty slot belongs with
the second group.
Returning quietly would make the one case that
indicates a desynchronised or modified client — a cast from a slot that
holds nothing — indistinguishable from the ordinary races the quiet
returns exist to absorb, and would hide the exact failure that
[SW-063](SW-063-one-cast-controller-per-active-hand-slot-built-from-the-equipped-rows.md)'s
rebuild-on-change is there to prevent.

Falling back to the bare swing is rejected for the same reason: it would
turn a bug into damage, so a client whose hand view has drifted would
keep landing hits and nothing would ever surface the drift.

**Verification Description**
An integration test calls `damageEnemy` for an active slot with nothing
equipped and asserts the call is rejected and the enemy's HP is
unchanged; a second asserts the same for a slot index above the
account spirit's active cap; a third equips a card, sacrifices it without
unequipping, then casts from that slot and asserts a rejection rather
than a module panic.

## Relations

**Realizes**

- [SYS-007](SYS-007-the-hand-is-a-spirit-level-gated-card-loadout.md)

**Related**

- [SW-062](SW-062-damage-enemy-identifies-the-card-by-the-callers-own-hand-slot.md)
- [SW-063](SW-063-one-cast-controller-per-active-hand-slot-built-from-the-equipped-rows.md)

## Changes

- **2026-12-24** — Set active: implementation of STR-018 began.
  The spec is authored, reviewed and approved, so it now generates a
  traceable for the code written in this increment to anchor against.
