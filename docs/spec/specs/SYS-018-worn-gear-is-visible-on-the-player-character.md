**Title**
Worn gear is visible on the player's own character in the world

**Lens**: SYS

**Status**: active

**Description**
The local player's character is drawn wearing what it has equipped, in all twelve equip positions, and the picture follows every equip, unequip and death.
What is drawn comes only from the server's equipped rows; the client never shows an item before the server has accepted it.
The picture is cosmetic: it feeds no stat, hit test or reducer call.

An item may be hidden in a pose where the body or another item covers it, such as a ring seen from behind.

**Rationale**
Gear is the half of the build that is lost on death, so it has to be felt while it is worn.
Drawing from server rows rather than from the click keeps a rejected equip from ever appearing on the character.

**Verification Description**
Reviewed through the SW specs that realize it, plus a browser check that equips each item once and sees it appear.

## Relations

**Related**

- [SYS-001](SYS-001-equip-gear-to-change-combat-stats.md) — the same equipped rows, read there for stats
- [SYS-006](SYS-006-death-destroys-gear-and-un-attuned-cards-keeps-only-what-was-attuned.md) — the loss this makes visible

## Changes

- **2026-12-27** — Set active: implementation of STR-021 began.
