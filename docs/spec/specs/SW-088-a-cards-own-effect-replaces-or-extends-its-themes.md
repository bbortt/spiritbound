**Title**
A card's own effect replaces or extends its theme's effect

**Lens**: SW

**Status**: active

**Description**
The client looks an effect up by the card's slug first and by the card's theme second.
A card with an entry of its own plays that entry, and every other card plays its theme's effect.
A card's own entry is handed the theme's effect, so it can play it and add to it, or leave it out.
Adding an entry changes no other card, and the card keeps its theme.
No card has an entry of its own yet.

**Rationale**
Every skill is meant to look individual later, and the themes are the first step towards that.
Without this lookup, the first individual effect would have to split a theme or add a special case where the cast is drawn.
Handing over the theme's effect avoids copying it just to add one detail.

**Verification Description**
A unit test over the lookup uses a made-up entry to assert three cases: a card without an entry gets its theme's effect, a card with one gets its own, and an entry that extends its theme yields the marks of both.

## Relations

**Realizes**

- [SYS-007](SYS-007-the-hand-is-a-spirit-level-gated-card-loadout.md)

**Related**

- [SW-087](SW-087-a-cast-looks-like-its-cards-theme-not-its-shape.md) — the theme effects this falls back to
- [CON-051](CON-051-a-cast-effect-shows-exactly-the-area-the-cast-hits.md) — which binds a card's own effect as well
- [NF-001](NF-001-a-cast-effect-is-bounded-to-48-marks-and-700-milliseconds.md) — which binds a card's own effect as well

## Changes

- **2026-12-30** — Set active: implementation of STR-024 began.
  The spec is authored, reviewed and approved, so it now generates a traceable for the code written in this increment to anchor against.
