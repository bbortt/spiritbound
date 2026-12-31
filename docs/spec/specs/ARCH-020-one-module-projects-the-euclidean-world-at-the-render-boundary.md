**Title**
One module projects the Euclidean world, at the render boundary

**Lens**: ARCH

**Status**: active

**Description**
The world is a flat plane, simulated in plain Euclidean x and y.
The view onto it is a fixed oblique one without rotation: x passes through, and y is multiplied by one vertical scale factor.
`client/src/worldView.ts` holds that factor, the transform from world space to render space, its inverse, and the drawing depth of an object standing at a world y.
Render space is what Phaser calls its own world coordinates: the camera's scroll and zoom apply after it.

- Only what lies on the ground is foreshortened, by taking the factor as its vertical scale.
  A figure or a prop moves to its projected position and keeps its own proportions, and a character's feet stand on that position.
  An enemy without art is drawn as the circle the hit test uses, so that circle is foreshortened like the ground.
- Depth comes from the point where an object touches the ground, never from its picture's middle or top.
- A cursor position is converted back once, where input enters, and everything after that works in world coordinates.
- The factor is a rendering decision: it is a constant in this module and not a value in `content/config.json`.
- The server, the rules and the hit geometry never read the factor.

The factor is 0.65.
The game and the preview page both draw through this module, and only the preview page passes another factor.

**Rationale**
A projection that reaches the rules turns every range, speed and balance number into a statement about a camera.
Slowing north-south movement in the simulation would also count the foreshortening twice, because the view alone already makes it cover fewer pixels.
With one module and its inverse, drawing and clicking cannot disagree about where a point is.

**Verification Description**
A unit test converts points to render space and back at several factors and expects the same points, and expects a factor of 1 to change nothing.
It finds a drawn point again through a scrolled and zoomed camera.
It asserts that what lies on the ground is squashed and a standing figure is not, that an object further south draws in front, and that every depth in a zone stays between the ground effects and the hit flash.
Reviewed by confirming that nothing under `spacetimedb/` and not `castGeometry.ts` refers to the module.

## Relations

**Related**

- [ARCH-003](ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md) — the hit geometry that stays in world space
- [ARCH-019](ARCH-019-the-effect-preview-page-runs-the-games-effect-code-and-never-ships.md) — the page the factor is judged on
- [CON-003](CON-003-chase-speed-is-always-slower-than-player-move-speed.md) — would depend on direction if the simulation were projected
- [CON-051](CON-051-a-cast-effect-shows-exactly-the-area-the-cast-hits.md) — measured in world space, before the projection

## Changes

- **2026-12-31** — Set active: step 1 of GitHub issue #197 began.
  The issue's work order asks for this spec and its implementation together, so it now generates a traceable to anchor against.
- **2026-12-31** — Fixed the factor at 0.65, and extended the module's use from the preview page to the game.
  The owner chose the value on the preview page against the real art.
  Also added that a character's feet stand on its position: a fixed offset below it does not shrink with the factor, so the figure looked detached from the ground.
- **2026-12-31** — Said that an enemy's placeholder circle is foreshortened.
  Drawn upright it was taller than the body the hit test uses, so an enemy could visibly touch a cast's outline and not be hit, against CON-051.
