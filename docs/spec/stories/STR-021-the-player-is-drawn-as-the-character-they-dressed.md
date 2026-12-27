**Title**
The player is drawn as the character they dressed, not as a blue circle

**Status**: done

**Business Value**
"Gear is your body" is a design pillar, and today gear is only a list of names and numbers in a panel.
Seeing a found chestplate on the character is the cheapest reward a drop can give, and losing it on death means more when it was visibly worn.

**Problem / Context**
`GameScene` draws the local player as a filled blue circle, with a white dot on its rim for the aim direction.
Nothing on screen changes when an item is equipped, and nothing shows a swing or a cast except a flash and a projectile.

`tools/paperdoll/build.py` already produces the missing art: animated, stackable layers for all 22 items in `content/equipment.json`, on a male and a female body, in the same LPC style as the zone's tiles.
Its output is gitignored and nothing in the client reads it.

**Solution Approach**
Commit the layers the tool builds under `client/public/paperdoll/`, with their manifest and credits, so the client loads them like any other static file and no build needs Python.

Two plain functions hold the decisions, outside the scene so they can be unit-tested.
One turns the worn items into an ordered stack of layers; the other turns movement, aim and the current action into an animation row and frame.
`GameScene` keeps one container of sprites in place of the circle, at the same position and depth, and applies the two results to it.

The container stands where the circle stood: the art is drawn at the tiles' own scale (1.5), with the feet on the circle's lower edge.
Movement, hit tests and effects keep reading the same position, so this story changes no combat geometry.
The white aim dot stays, because four facings are too coarse to aim by.
If no layer can be drawn at all, the circle the doll replaced is drawn instead, so a missing manifest or unfetched Git LFS art leaves the player visible rather than absent.

The body is one client constant, `male`, since no character choice exists to read it from.

Python with Pillow is an approved offline art tool in `004-technology-contract.md`.

**Acceptance Criteria**

- The local player appears as a paper-doll character; the blue circle is no longer drawn.
- A new life starts wearing the worn dagger, a sleeveless shirt and shorts.
- Equipping or unequipping an item in the inventory or character sheet changes the character without a reload, for every item in `content/equipment.json`.
- Two different rings, and two different earrings, are each visible on their own side.
- Reloading the page shows the same outfit as before the reload.
- The character walks in the direction it moves and stands still when it stops.
- A basic attack or a physical card plays a weapon swing towards the cursor, and a magical card plays the spellcast animation.
- On death the character falls while still wearing its gear, and the next life starts without that gear.
- Damage, range, cooldowns and movement speed are unchanged.
- `client/public/paperdoll/CREDITS.txt` is part of the client build.

**Out of scope**

- Other players, who stay grey circles.
  Their gear is already readable by every client, so dressing them is a follow-up that reuses both functions (issue #149).
- Choosing a body, hair or skin.
  That belongs to character creation, which is issue #148.
- The character in the character sheet's equipment panel.
- Enemies and NPCs.
- Item icons for the inventory and ground drops.
- Weapon trails, hit reactions, and blending a walk with an attack.

## Relations

**Realizes**

- [SYS-018](../specs/SYS-018-worn-gear-is-visible-on-the-player-character.md)
- [SW-077](../specs/SW-077-doll-layers-are-the-base-body-plus-worn-items-sorted-by-depth.md)
- [SW-078](../specs/SW-078-an-action-animation-outranks-walking-and-faces-the-aim.md)
- [SW-079](../specs/SW-079-a-dead-character-keeps-its-outfit-until-the-next-life.md)
- [ARCH-016](../specs/ARCH-016-paper-doll-art-is-committed-build-output-covering-every-item.md)
- [ARCH-017](../specs/ARCH-017-a-doll-sheet-loads-when-first-worn-not-at-startup.md)

**Related**

- [SYS-001](../specs/SYS-001-equip-gear-to-change-combat-stats.md) — the equip capability this makes visible
- [SW-005](../specs/SW-005-paper-doll-grid-fixes-each-slot-to-one-position.md) — the character sheet's slot grid, also called a paper doll; unchanged
- [ARCH-003](../specs/ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md) — hits are still confirmed at the moment of the click, not on an animation frame
- [ARCH-001](../specs/ARCH-001-item-tables-public-with-client-side-ownership-filter.md) — why other players' gear is already available to a follow-up
