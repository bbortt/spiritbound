**Title**
Worn gear is visible on the player's own character in the world

**Lens**: SYS

**Status**: active

**Description**
Every character on screen is drawn wearing what it has equipped, in all twelve equip positions, and the picture follows every equip, unequip and death.
That covers the local player's own character and every other player's: each figure is built from its own equipped rows, so a second client sees the first one's gear change without a reload.
What is drawn comes only from the server's equipped rows; the client never shows an item before the server has accepted it.
The picture is cosmetic: it feeds no stat, hit test or reducer call.

An item may be hidden in a pose where the body or another item covers it, such as a ring seen from behind.

**Rationale**
Gear is the half of the build that is lost on death, so it has to be felt while it is worn.
Drawing from server rows rather than from the click keeps a rejected equip from ever appearing on the character.

**Verification Description**
Reviewed through the SW specs that realize it, plus a browser check that equips each item once and sees it appear.
With two clients open, each sees the other's outfit change without a reload, and a client that joins later sees everyone already dressed.

## Relations

**Related**

- [SYS-001](SYS-001-equip-gear-to-change-combat-stats.md) — the same equipped rows, read there for stats
- [SYS-006](SYS-006-death-destroys-gear-and-un-attuned-cards-keeps-only-what-was-attuned.md) — the loss this makes visible

## Changes

- **2026-12-27** — Set active: implementation of STR-021 began.
- **2026-12-29** — Widened from the local character alone to every character drawn in the world, because other players are now dressed from their own equipped rows (issue #149).
  The local behaviour is unchanged; the same layer stack, pose and death rules are applied to each figure, so wording that named only the local player would have described the screen incorrectly.
