**Title**
A dead character keeps the outfit it died in until the next life begins

**Lens**: SW

**Status**: active

**Description**
While the local character is dead, the doll keeps the layers it had when it was last alive, although the server has already deleted its equipped rows.
When the next life's character row arrives, the outfit is recomputed from that life's own rows and nothing from the previous life remains.

The rule must hold whichever arrives first, the deleted gear rows or the character's death.
Only the drawing is held back: the inventory and character sheet empty at once, as they do today.

**Rationale**
Death deletes the gear in the same server transaction that ends the life.
A doll that simply mirrored the rows would strip to its undershirt and then fall over, which reads as a glitch.

**Verification Description**
Unit tests feed both arrival orders and assert that the outfit is unchanged while dead and rebuilt for the next character.
A browser check dies wearing at least three items, sees them during the fall, and sees only the starter outfit after returning.

## Relations

**Realizes**

- [SYS-018](SYS-018-worn-gear-is-visible-on-the-player-character.md)

**Related**

- [SW-026](SW-026-death-always-destroys-gear-and-a-spiritless-account-loses-every-card.md) — deletes the rows; unchanged
- [SW-056](SW-056-every-life-starts-with-the-starter-weapon-equipped.md) — what the next life wears
- [SW-077](SW-077-doll-layers-are-the-base-body-plus-worn-items-sorted-by-depth.md) — the recomputation this suspends

## Changes

- **2026-12-27** — Set active: implementation of STR-021 began.
