**Title**
A cast effect is bounded to 48 marks and 700 milliseconds

**Lens**: NF

**Status**: active

**Description**
One cast draws at most 48 marks, where a mark is one spark, chip, wisp, ring or trail segment.
Everything it draws is removed within 700 milliseconds.
Neither number depends on how many enemies are on screen or how many were hit.
This binds theme effects and a card's own effects alike.
Both numbers are a first pass and may change after a playtest.

**Rationale**
Combat is busiest exactly when many enemies are on screen, so the cost of a cast must not grow with them.
The shortest cooldown on a shipped card is 1.2 seconds, so at 700 milliseconds a card's effect is always gone before the same card can be cast again.
That also keeps the number of effects on screen no higher than the number of cards in the hand.

**Verification Description**
A unit test asserts for every theme in every shape that the number of marks is at most 48 and the duration at most 700 milliseconds.
Review confirms that the drawing code destroys what it created when the effect ends.

## Relations

**Related**

- [SW-087](SW-087-a-cast-looks-like-its-cards-theme-not-its-shape.md)
- [SW-088](SW-088-a-cards-own-effect-replaces-or-extends-its-themes.md)

## Changes

- **2026-12-30** — Set active: implementation of STR-024 began.
  The spec is authored, reviewed and approved, so it now generates a traceable for the code written in this increment to anchor against.
