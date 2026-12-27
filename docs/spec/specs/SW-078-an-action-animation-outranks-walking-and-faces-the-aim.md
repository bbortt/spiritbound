**Title**
An attack or cast animation outranks walking and faces the aim; otherwise the doll faces its movement

**Lens**: SW

**Status**: active

**Description**
A pure function picks the animation, facing and frame of the doll.
All layers show the same one.

In order of precedence:

1. **Dead** — `hurt`, played once, holding its last frame.
2. **Acting** — the action's animation, played once over 400 ms, facing the aim direction at the moment it started.
   A new action replaces a running one.
3. **Moving** — `walk` frames 1 to 8, looping every 800 ms, facing the movement direction.
4. **Otherwise** — `walk` frame 0, keeping the last facing.

A basic attack or a card of the physical school is a swing; a card of the magical school is `spellcast`.
A swing is `slash`, unless the main-hand item has no `slash` art, in which case it is `thrust`.
An empty main hand slashes.

A direction maps to the facing of its larger axis; an exact diagonal faces left or right.

Moving during an action does not interrupt it: the character slides until the action ends.
The animation starts with the cast and delays nothing, so hits and reducer calls keep their present timing.

**Rationale**
400 ms fits inside the 500 ms basic-attack cooldown, so repeated attacks each play in full.

Choosing between slash and thrust from the art means a new staff or spear needs no extra field in `equipment.json`: upstream draws polearms thrusting and never slashing.
The weapon's geometry shape was considered as the signal and rejected, because it describes the hit area and would tie balance changes to animation.

Sliding is accepted because the art has no separate legs to keep walking.

**Verification Description**
Unit tests assert: each precedence pair; the four facings and the diagonal; frame 0 when standing and frames 1 to 8 when walking; an action ending at 400 ms; `hurt` holding its last frame; a staff thrusting, and a dagger and an empty hand slashing; the school-to-animation mapping.
A browser check confirms that damage numbers appear at the same moment as before.

## Relations

**Realizes**

- [SYS-018](SYS-018-worn-gear-is-visible-on-the-player-character.md)

**Related**

- [ARCH-003](ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md) — geometry is confirmed at cast time, which the animation must not delay
- [SW-063](SW-063-one-cast-controller-per-active-hand-slot-built-from-the-equipped-rows.md) — the cast descriptor, which gains the card's school
- [SW-008](SW-008-bare-weapon-swing-substitutes-weapon-stats-for-a-card.md) — the basic attack this animates

## Changes

- **2026-12-27** — Set active: implementation of STR-021 began.
