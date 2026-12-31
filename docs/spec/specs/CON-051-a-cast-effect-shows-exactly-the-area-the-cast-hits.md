**Title**
A cast effect shows exactly the area the cast hits

**Lens**: CON

**Status**: active

**Description**
Every mark an effect draws, including the mark's own size, stays inside the area given by the cast's range and half-angle.
The marks also reach at least 90 % of the range, so the effect does not look shorter than the cast.
The outline is drawn at the exact range and half-angle.
The numbers are the ones the hit test uses, and an effect holds no range or angle of its own.
This binds theme effects and a card's own effects alike.

All of this is measured in world space, where the hit test works.
The view foreshortens the finished drawing as a whole, so a round area appears as an ellipse and still covers exactly the same ground.

The area is measured to the ground, as the hit test does before it adds the enemy's body: an enemy whose body touches the outline is hit.
The flash on a struck enemy marks that enemy and not the area, so it is exempt.
So is the short flash on the caster, whose size is the character's and not the cast's.

**Rationale**
Players aim with their eyes.
An effect that spills over the edge promises a hit that does not happen, and one that stops short hides reach the player paid MP for.
Under permadeath, misjudging that distance can cost a character.

**Verification Description**
A unit test computes the marks for every theme in every shape, at several moments of the effect and for several aim directions.
It asserts that each mark lies inside the area with its full size, and that the furthest mark reaches at least 90 % of the range.

## Relations

**Related**

- [SW-064](SW-064-cast-geometry-is-derived-from-the-cards-shape-not-stored-per-card.md) — the source of range and half-angle
- [ARCH-003](ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md) — why the client's geometry is what decides a hit
- [SW-087](SW-087-a-cast-looks-like-its-cards-theme-not-its-shape.md)
- [SW-088](SW-088-a-cards-own-effect-replaces-or-extends-its-themes.md)
- [ARCH-020](ARCH-020-one-module-projects-the-euclidean-world-at-the-render-boundary.md) — the projection applied on top

## Changes

- **2026-12-30** — Set active: implementation of STR-024 began.
  The spec is authored, reviewed and approved, so it now generates a traceable for the code written in this increment to anchor against.
- **2026-12-31** — Said that the area is measured in world space.
  The game now draws the ground foreshortened (GitHub issue #197), so "exactly the area" was ambiguous between world and screen.
  The constraint and its test are unchanged.
