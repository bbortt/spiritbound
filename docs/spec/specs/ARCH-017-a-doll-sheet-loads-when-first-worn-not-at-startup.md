**Title**
A doll sheet is loaded when it is first worn, not at startup

**Lens**: ARCH

**Status**: active

**Description**
At startup the client loads the manifest and the base sheets of one body.
An item's sheets are requested the first time the item appears in the stack, and stay loaded for the session.

Until a sheet has arrived, the doll is drawn without that layer; it neither waits nor shows a placeholder for it.
If a sheet fails to load, the doll stays without it and the failure is logged to the console once.
If no sheet at all can be drawn — the manifest is missing, or the art arrives as Git LFS pointer text — the circle the doll replaced is drawn instead, so the player is never invisible.

**Rationale**
The files are small but the textures are not: one body's 39 sheets are about 0.5 MB to download and about 143 MB decoded.
Loading everything would spend that on items the player may never find, and the cost would grow with each item added.
A full outfit uses a fraction of it.

Never unloading is the simple choice.
While only the local player was dressed, it was bounded by what one player wears in a session.
Now that every player on screen is dressed, the bound is the union of what they all wear, deduplicated by the one shared cache.
That is still a fixed ceiling — the sheets of the single body in play, reached only if the players on screen between them wear every item — rather than a cost that grows with the session or with the number of players.
Revisit it if character creation makes a second body selectable, which multiplies the ceiling, or if the item pool outgrows it.

**Verification Description**
A browser check with the network panel open: a fresh life requests the base sheets and the worn dagger's only; equipping another item requests that item's sheets once, and equipping it again requests nothing.
With one sheet blocked, the character still appears without it, and a single error is logged.
With the manifest blocked, the scene still starts and the player is drawn as the circle.

## Relations

**Related**

- [SW-077](SW-077-doll-layers-are-the-base-body-plus-worn-items-sorted-by-depth.md) — decides which sheets are needed
- [ARCH-016](ARCH-016-paper-doll-art-is-committed-build-output-covering-every-item.md) — where they are served from

## Changes

- **2026-12-27** — Set active: implementation of STR-021 began.
- **2026-12-29** — Revisited after other players were dressed too (issue #149), which is what this rationale asked for.
  The never-unload choice stands: the ceiling is now the union of every outfit on screen against one shared cache, still capped by the manifest's sheets for the single body in play.
