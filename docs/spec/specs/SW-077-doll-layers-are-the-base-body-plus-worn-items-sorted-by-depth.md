**Title**
The doll's layers are the base body plus every worn item, sorted by the manifest's depth

**Lens**: SW

**Status**: active

**Description**
A pure function takes the character's equipped items (slug, slot, ordinal), a body and the paper-doll manifest, and returns the sheets to draw, back to front.

- The base is always body, head and hair.
- The undershirt is included only while the chest slot is empty, and the shorts only while the legs slot is empty.
- A ring or earring uses the half matching its slot ordinal: `<slug>.0` or `<slug>.1`.
- Every other item uses all sheets listed under its slug, which can be two: one behind the body and one in front.
- Sheets are sorted by ascending `z`.
  At equal `z` a base sheet goes below an item sheet, so a cap covers the hair it shares a depth with.

An equipped slug the manifest does not know adds no layer and does not throw.

The caller recomputes the stack from the client's subscribed row cache, filtered to the living character, whenever an equipped item, item instance, item definition or the character itself changes.
It does not rely on the order in which those rows arrive.

**Rationale**
Depth lives in the manifest because it belongs to the art: a cloak and a sword need different depths, and slot order cannot express a weapon that is partly behind the body.

Reading the cache avoids an ordering trap.
The scene's existing equipped-item callback discards rows that arrive before the character row, which would leave a freshly loaded character undressed.

Ignoring an unknown slug keeps a server that is one item ahead of the client playable.
Missing art is caught earlier, by the test in ARCH-016.

**Verification Description**
Unit tests assert: an unequipped character yields body, head, hair, shirt and shorts; a chest item removes the shirt and a legs item removes the shorts; the same ring in ordinals 0 and 1 yields its two different halves; a weapon with two sheets places one below the body and one above; a cap sorts above the hair; an unknown slug yields the same stack as no item.
A browser check reloads the page with gear equipped and sees the same outfit.

## Relations

**Realizes**

- [SYS-018](SYS-018-worn-gear-is-visible-on-the-player-character.md)

**Related**

- [SW-006](SW-006-inventory-click-picks-first-empty-dual-slot-ordinal.md) — decides which ordinal a ring or earring lands in
- [ARCH-016](ARCH-016-paper-doll-art-is-committed-build-output-covering-every-item.md) — the manifest this reads

## Changes

- **2026-12-27** — Set active: implementation of STR-021 began.
