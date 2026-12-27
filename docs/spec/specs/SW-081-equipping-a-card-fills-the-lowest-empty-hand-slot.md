**Title**
Equipping a card fills the lowest empty hand slot and never replaces a card

**Lens**: SW

**Status**: active

**Description**
When the player equips a card from the collection or spirit panel, the client targets the lowest slot index of that card's type that is unlocked and empty.
Active and passive slots are numbered and searched separately.

When every unlocked slot of the type is taken, Equip is disabled and no call is sent.
The panel never targets an occupied slot, so equipping never removes a card from the Hand.

The server keeps its replace-on-exact-slot rule for callers that name a slot on purpose.

**Rationale**
The panel used the number of equipped cards as the slot index, which names an occupied slot as soon as an earlier one has been emptied.
The server then replaces the card there, correctly by its own rule, and the player loses a card from the Hand without being asked.

Lowest first is what a player sees on screen: the hole closes, and the card gets the key shown on that slot.
Shifting the later cards down on unequip was rejected, because it would silently change which key casts which card.

**Verification Description**
Unit tests on the decision assert: an empty Hand gives slot 0; slots 0 and 1 taken gives 2 when three are unlocked; only slot 1 taken gives 0; a full type refuses; a passive card ignores the active slots.
The third case fails against the counting approach, which gives 1.
A browser check fills two active slots, empties the first, equips a third card and sees the second unchanged.

## Relations

**Realizes**

- [SYS-007](SYS-007-the-hand-is-a-spirit-level-gated-card-loadout.md)

**Related**

- [SW-006](SW-006-inventory-click-picks-first-empty-dual-slot-ordinal.md) — the same choice for rings and earrings
- [SW-027](SW-027-hand-slot-caps-grow-with-spirit-level-independently-for-active-and-passive.md) — how many slots are unlocked
- [SW-028](SW-028-equip-card-enforces-level-gate-and-hand-slot-cap-replacing-only-the-exact-slot.md) — the replacement rule this avoids triggering
- [SW-063](SW-063-one-cast-controller-per-active-hand-slot-built-from-the-equipped-rows.md) — why the slot decides the key

## Changes

- **2026-12-27** — Set active: implementation of STR-022 began.
