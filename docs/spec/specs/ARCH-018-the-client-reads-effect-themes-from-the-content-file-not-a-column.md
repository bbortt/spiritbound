**Title**
The client reads effect themes from the content file, not from a database column

**Lens**: ARCH

**Status**: active

**Description**
The client imports `content/cards.json` at build time and finds a card's theme by its slug.
`card_definition` gets no theme column, the seeder ignores the field, and no reducer reads it.
The client imports the plain JSON and not the validator, so the browser bundle does not gain Zod.
Everything that affects the game, such as damage, cooldown and MP cost, still comes from the subscribed `card_definition` row.
Outside the preview page, the slug and the theme are the only fields the client may read this way.

**Rationale**
A theme changes only what is drawn, so the server has no use for it.
A column would cost a schema change on a table that already holds rows, new client bindings and a republish, all for a value the server never reads.
The preview page needs the themes without a database, so the client has to read the file in any case.
The cost is that an open browser tab can be older than the database after a deploy.
For a theme that means a plain-looking cast until the page is reloaded, which is acceptable.
For damage it would not be, which is why the exception stops at the theme.

**Verification Description**
Reviewed by confirming that `card_definition` has no theme column, that client code outside the preview page reads only the slug and the theme from `content/cards.json`, and that it does not import `content/validate.ts`.

## Relations

**Related**

- [SYS-008](SYS-008-content-is-authored-as-json-validated-then-idempotently-seeded.md) — the path that game-affecting content keeps taking
- [ARCH-009](ARCH-009-content-loaders-are-split-from-pure-validators-so-spacetimedb-can-tree-shake-node-fs.md) — the split that keeps the validator apart from its file loader
- [SW-086](SW-086-an-active-card-declares-one-of-five-effect-themes-and-a-passive-declares-none.md)
- [ARCH-019](ARCH-019-the-effect-preview-page-runs-the-games-effect-code-and-never-ships.md)

## Changes

- **2026-12-30** — Rewrote "the theme is the only field the client may read
  this way" as "outside the preview page, the slug and the theme are the only
  fields".
  The old sentence was wrong twice over against its own Verification
  Description, which already said "client code outside the preview page reads
  only the slug and the theme": `client/src/preview.ts` reads `type`, `name`,
  `shape` and `slug` to build its card list, and `castEffects.ts`'s `THEME_OF`
  map reads `slug` alongside `theme` on every build.
  No behaviour claim changed.
- **2026-12-30** — Set active: implementation of STR-024 began.
  The spec is authored, reviewed and approved, so it now generates a traceable for the code written in this increment to anchor against.
