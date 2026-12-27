**Title**
A card above the character's level renders locked and names the level it needs

**Lens**: SW

**Status**: active

**Description**
In the collection and spirit panels, an unequipped card whose `minCharacterLevel` exceeds the character's level is dimmed in the grid and marked "🔒 Lv N", where N is the level it needs.
Selecting it shows a disabled Equip button and the line "Needs character level N (you are M)".
A click cannot send the equip call.

The boundary is inclusive: at exactly level N the card is offered.
The panel follows the character's level as it changes, including back down when a new life starts.

The level gate covers equipping only.
Attune, unattune, sacrifice and unequip do not depend on it, because the server does not gate them by level either.

When the card is also above the spirit's rarity ceiling, both reasons are shown.
They have different remedies, and naming only one would send the player to the next refusal.

**Rationale**
The server already refuses the call, but a refused reducer call is invisible in the client, so the player sees a button that does nothing beside a slot that is open.
Slots follow the spirit's level and cards follow the character's, and nothing on screen says which of the two is in the way.

Showing the server's error after the click was considered and rejected: the client already holds both numbers, and the item and rarity gates are both shown before the click.

**Verification Description**
Unit tests on the decision assert: one level below the requirement refuses and names the level; exactly at it, the card is offered; a card that is both under-level and above the ceiling reports both reasons.
The panel takes the lock, the message and the button state from that decision instead of comparing levels again.
A browser check at level 3 selects Lantern Ward, sees the message and the disabled button, reaches level 4 with the panel open and equips it.

## Relations

**Realizes**

- [SYS-007](SYS-007-the-hand-is-a-spirit-level-gated-card-loadout.md)

**Related**

- [SW-028](SW-028-equip-card-enforces-level-gate-and-hand-slot-cap-replacing-only-the-exact-slot.md) — the server gate this mirrors
- [SW-035](SW-035-cards-above-the-ceiling-render-locked-and-the-header-names-the-ceiling.md) — the rarity lock shown the same way
- [SW-055](SW-055-equip-enforces-the-items-min-level.md) — the item counterpart, which already describes this card behaviour as existing

## Changes

- **2026-12-27** — Set active: implementation of STR-022 began.
