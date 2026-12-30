**Title**
A cast effect is drawn beneath every enemy warning

**Lens**: CON

**Status**: active

**Description**
Everything a player's attack draws on the ground sits above the terrain and beneath the red circle of an enemy's telegraphed cast.
This covers theme effects, a card's own effects, the outline and the flash on the caster, as well as the outline and ball of the bare weapon swing.
Two things are exempt.
The aim indicator is a thin line shown only while the player holds a key, and it must be visible to be aimed with.
The flash on a struck enemy sits on the enemy's body, which already covers the centre of its own circle.

**Rationale**
The red circle is the one thing on screen that says where not to stand, and missing it can end a character for good.
Until now the outline and the ball were drawn above it.
Drawing order guarantees visibility for any number of casts, while making effects more transparent would only reduce the problem.

**Verification Description**
A unit test asserts that the drawing depth of cast effects is above the terrain's and below the enemy warning's, both taken from the constants the scene uses.
Review confirms that the scene draws the listed elements at that depth.
On the preview page with the warning switched on, the circle stays fully visible while each theme plays across it.

## Relations

**Related**

- [SW-012](SW-012-telegraphed-cast-fires-once-after-its-duration-hitting-everyone-in-range.md) — the cast the red circle announces
- [SW-008](SW-008-bare-weapon-swing-substitutes-weapon-stats-for-a-card.md) — the bare swing, which keeps its look and moves beneath the warning
- [SW-087](SW-087-a-cast-looks-like-its-cards-theme-not-its-shape.md)

## Changes

- **2026-12-30** — Set active: implementation of STR-024 began.
  The spec is authored, reviewed and approved, so it now generates a traceable for the code written in this increment to anchor against.
