**Title**
A cast looks like what its card does

**Status**: done

**Business Value**
Cards are the soul of a character, and today they all feel like the same card in another colour.
A player who earns Hollow Bell should see a bell, not the green outline they already had from Hearth Ring.
Telling casts apart at a glance is also what lets a player learn their own hand by playing it.

**Problem / Context**
Every card cast draws the same outline and the same small ball flying towards the cursor, even when the ability spreads around the caster.
Only the colour differs, and it stands for the shape, so Hearth Ring, Ashward Circle and Hollow Bell look identical.
The outline and the ball are also drawn above the red circle an enemy's telegraphed cast shows, so a player's own cast can cover the warning they need to read.
Damage numbers also appear the moment the key is released, long before the ball arrives, so the blow and its result look unrelated.
This is GitHub issue #169.

**Solution Approach**
Give every active card a `theme` in `content/cards.json`, one of `fire`, `earth`, `blade`, `spirit` and `sound`.
The client reads it from the content file and draws one effect per theme, inside the area the cast really hits and beneath enemy warnings.
A struck enemy shows its damage when the effect reaches it, while the server keeps resolving the hit at once.
Effects are looked up by card first and by theme second, so a later story can give a single card its own effect.
Where the marks of an effect go is computed in a plain module without Phaser, so the area and the limits are unit-tested.
A development-only page plays each card's effect without a database or a character, for judging the look by eye.

The active cards are themed as follows:

| Theme    | Cards                                                          |
| -------- | -------------------------------------------------------------- |
| `fire`   | Ember Strike, Hearth Ring                                      |
| `earth`  | Stone Split, Ashward Circle, Bridgewright's Cleave, Stand Firm |
| `blade`  | River Knife, Mason's Arc, Threshing Arc                        |
| `spirit` | Soul Pulse, Spirit Lance, Ochre Lash                           |
| `sound`  | Hollow Bell                                                    |

**Acceptance Criteria**

- Every active card in `content/cards.json` has the theme listed above, and content validation rejects an active card without one.
- Hearth Ring, Ashward Circle and Hollow Bell can be told apart on the preview page without reading their names, confirmed by the project owner.
- No card cast draws the flying ball any more.
- For every theme and shape, the effect stays inside the cast's area and reaches its edge.
- The damage number, HP bar and death of a struck enemy appear when the effect reaches it, at most 200 milliseconds after the cast unless the server answers later.
- An enemy's red circle stays fully visible while a cast effect plays across it.
- A card can be given its own effect without changing its theme or any other card.
- The preview page plays every active card, and a release build does not contain it.

**Out of scope**

- Individual effects for single cards.
  This story only makes them possible.
- Other players' effects, which is GitHub issue #170.
- Sound, since the client has no audio yet.
- A new look for the bare weapon swing.
  It keeps its outline and ball, which move beneath enemy warnings and follow the new timing.
- Any change to damage, reach, cooldown or MP cost.

## Relations

**Realizes**

- [SW-086](../specs/SW-086-an-active-card-declares-one-of-five-effect-themes-and-a-passive-declares-none.md)
- [SW-087](../specs/SW-087-a-cast-looks-like-its-cards-theme-not-its-shape.md)
- [SW-088](../specs/SW-088-a-cards-own-effect-replaces-or-extends-its-themes.md)
- [SW-089](../specs/SW-089-a-hit-is-shown-when-the-effect-reaches-the-enemy-within-200-milliseconds.md)
- [ARCH-018](../specs/ARCH-018-the-client-reads-effect-themes-from-the-content-file-not-a-column.md)
- [ARCH-019](../specs/ARCH-019-the-effect-preview-page-runs-the-games-effect-code-and-never-ships.md)
- [CON-051](../specs/CON-051-a-cast-effect-shows-exactly-the-area-the-cast-hits.md)
- [CON-052](../specs/CON-052-a-cast-effect-is-drawn-beneath-every-enemy-warning.md)
- [NF-001](../specs/NF-001-a-cast-effect-is-bounded-to-48-marks-and-700-milliseconds.md)

**Related**

- [SW-063](../specs/SW-063-one-cast-controller-per-active-hand-slot-built-from-the-equipped-rows.md) — the cast descriptor, which gains the card's slug and theme colour
- [SW-064](../specs/SW-064-cast-geometry-is-derived-from-the-cards-shape-not-stored-per-card.md) — the geometry every effect is drawn to
- [SW-012](../specs/SW-012-telegraphed-cast-fires-once-after-its-duration-hitting-everyone-in-range.md) — the enemy cast whose warning stays on top
- [SYS-008](../specs/SYS-008-content-is-authored-as-json-validated-then-idempotently-seeded.md) — the content pipeline the new field goes through
