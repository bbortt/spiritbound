**Title**
The effect preview page runs the game's own effect code and never ships

**Lens**: ARCH

**Status**: active

**Description**
`client/preview.html` is a second page of the Vite development server.
It lists every active card, and choosing one plays its effect towards the cursor with the true hit area outlined.
An enemy warning circle can be switched on, to check that it stays visible.
The page calls the same effect module as `GameScene` and holds no effect code of its own.
It needs no database, no login and no character.
`vite build` keeps `index.html` as its only entry, so a release contains neither the page nor its script.

**Rationale**
Whether an effect looks right can only be judged by eye.
In the game that takes a running database, a character of the right level, the card as a drop and a spirit to equip it at, for each card.
A page with its own copy of the effects would drift from the game and approve something players never see.
Keeping it out of the release avoids shipping a tool players have no use for.

**Verification Description**
Reviewed by confirming that the preview script imports the effect module and defines no effects.
After `pnpm -C client build`, `client/dist/` contains no `preview.html`.

## Relations

**Related**

- [SW-087](SW-087-a-cast-looks-like-its-cards-theme-not-its-shape.md) — the looks it exists to judge
- [ARCH-018](ARCH-018-the-client-reads-effect-themes-from-the-content-file-not-a-column.md) — how it finds the cards without a database
- [CON-052](CON-052-a-cast-effect-is-drawn-beneath-every-enemy-warning.md) — the layering it lets a reviewer check

## Changes

- **2026-12-30** — Set active: implementation of STR-024 began.
  The spec is authored, reviewed and approved, so it now generates a traceable for the code written in this increment to anchor against.
