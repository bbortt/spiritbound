**Title**
The HUD and the character sheet name the equipped passive cards

**Lens**: SW

**Status**: active

**Description**
Each of the five passive slots at the bottom of the screen shows the name of the card equipped in it, and is empty when there is none.
The character sheet lists every equipped ward with the stats it adds, apart from the totals they are already part of.
Both follow equip, unequip and a new life without a reload.

**Rationale**
A ward has no button and no effect on screen, so its name in the slot is the only sign that it is on.
Without the list in the sheet, a total that is higher than the worn gear explains looks like an error.

**Verification Description**
A unit test maps equipped rows to the five passive slots and expects active cards, other characters' cards and missing instances to be left out.
The sheet and the HUD are reviewed in the running game with a ward equipped and then unequipped.

## Relations

**Realizes**

- [SYS-007](SYS-007-the-hand-is-a-spirit-level-gated-card-loadout.md)

**Related**

- [SW-063](SW-063-one-cast-controller-per-active-hand-slot-built-from-the-equipped-rows.md) — the active slots' counterpart

## Changes

- **2026-12-31** — Set active: implementation of STR-026 began.
  The owner approved the spec with its story, so it now generates a traceable to anchor against.
