**Title**
An active card declares exactly one of five effect themes, and a passive card declares none

**Lens**: SW

**Status**: active

**Description**
A card in `content/cards.json` carries a `theme` whose values are exactly `fire`, `earth`, `blade`, `spirit` and `sound`.
An active card must declare it: content validation rejects an active card without a theme, and names the card and the field.
A passive card must not declare it, and validation rejects one that does.
There is no default, and nothing derives a theme from the card's school or shape.

**Rationale**
The theme says what a card means, which no other field does: Hearth Ring, Ashward Circle and Hollow Bell share one shape and mean three different things.
A default would let a forgotten field ship as a wrong-looking card, which nobody notices until a player does.
That differs from `effectKind`, where an absent value has an obviously right meaning.
A passive card is never cast, so a theme on one would be a value nothing reads.

**Verification Description**
`content/cards.test.ts` accepts the shipped cards and an active card for each of the five values.
It rejects an active card without a theme, an unknown theme, and a passive card with one.

## Relations

**Realizes**

- [SYS-008](SYS-008-content-is-authored-as-json-validated-then-idempotently-seeded.md)

**Related**

- [SW-074](SW-074-the-effectkind-discriminator-decides-what-a-cast-does-and-absent-means-damage.md) — the other field that is only valid on active cards
- [SW-087](SW-087-a-cast-looks-like-its-cards-theme-not-its-shape.md) — what the theme decides

## Changes

- **2026-12-30** — Set active: implementation of STR-024 began.
  The spec is authored, reviewed and approved, so it now generates a traceable for the code written in this increment to anchor against.
