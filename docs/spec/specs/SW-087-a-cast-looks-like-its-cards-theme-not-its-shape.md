**Title**
A cast looks like its card's theme, not its shape

**Lens**: SW

**Status**: active

**Description**
When the local player casts a card, the client plays the effect of the card's theme:

- `fire`: sparks and a warm glow, in orange and gold.
- `earth`: dust and stone chips in brown and grey, with a short camera shake on every cast, hit or miss.
- `blade`: a clean pale trail along the swing, running outwards.
- `spirit`: soft light with drifting wisps, in pale blue.
- `sound`: thin rings that spread out one after another, in pale gold.

The shape decides only where the effect goes: outwards from the caster for `circle`, along the aim for the other three.
The flying ball is gone for card casts.
The outline of the area stays.
The theme also supplies the card's one colour, used for the outline, the aim indicator, the hand slot and the flash on a struck enemy.
No theme uses the red of an enemy warning.

A card the running client does not know, because the database was seeded from newer content, shows the outline alone in white.

**Rationale**
Colour used to stand for shape, which the outline already shows, so it told the player nothing new.
One colour per theme across the hand slot, the aim and the cast lets a player connect the key they press with what appears.
Keeping red for enemies means a red area on the ground always says "move".

**Verification Description**
A unit test asserts that the five themes have five different colours, and that a card's descriptor carries the colour of its theme.
It also asserts that an unknown card yields the white fallback instead of an error.
The looks themselves are Phaser drawing, which `005-testing-contract.md` §2 leaves to manual review: on the preview page, Hearth Ring, Ashward Circle and Hollow Bell are told apart without reading their names.

## Relations

**Realizes**

- [SYS-007](SYS-007-the-hand-is-a-spirit-level-gated-card-loadout.md)

**Related**

- [SW-063](SW-063-one-cast-controller-per-active-hand-slot-built-from-the-equipped-rows.md) — the descriptor that carries the colour
- [SW-086](SW-086-an-active-card-declares-one-of-five-effect-themes-and-a-passive-declares-none.md) — where the theme is declared
- [SW-088](SW-088-a-cards-own-effect-replaces-or-extends-its-themes.md) — how a single card departs from its theme
- [SW-089](SW-089-a-hit-is-shown-when-the-effect-reaches-the-enemy-within-200-milliseconds.md) — how fast the effect runs outwards
- [CON-051](CON-051-a-cast-effect-shows-exactly-the-area-the-cast-hits.md)

## Changes

- **2026-12-30** — Set active: implementation of STR-024 began.
  The spec is authored, reviewed and approved, so it now generates a traceable for the code written in this increment to anchor against.
