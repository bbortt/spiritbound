**Title**
The effectKind discriminator decides what a cast does, and absent means damage

**Lens**: SW

**Status**: active

**Description**
`card_definition` carries an `effectKind` column whose values are exactly `damage` and `taunt`.
In `content/cards.json` the field is optional, and an active card may declare either value.
A passive card that declares it is rejected by content validation, the same way an active card that declares `passiveKind` is rejected today.
Omitted means `damage`, so the cards shipped before the field existed need no edit, and the seeding path writes `damage` for any card that does not say otherwise.
The reducer that resolves a cast reads the discriminator off the card it derived from the caller's own hand slot and branches there: `damage` resolves exactly as it did before — shape, scaling, mitigation, threat from damage dealt, kill rewards — and `taunt` performs no damage resolution at all.
Everything upstream of that branch is shared and unchanged: the MP charge, the hand-slot derivation, the rejection of a cast from an empty slot, and the cooldown the cast controller enforces.
A bare weapon swing carries no card and is therefore always `damage`.
Both values stamp the caller's combat clock before the branch, because provoking an enemy is not standing around, so a taunt pushes out the HP-regen window exactly as a damage cast does.
The reducer keeps its name; only what it does for one of the two values changed.

**Rationale**
A card had exactly one verb — deal damage in a shape — and a non-damage active card had no way to say so, because the only discriminator on the row was `cardType`, which separates actives from passives and nothing else.
The smallest addition that opens the door is a second value on the card row, read at the one place a cast becomes an effect, rather than a second reducer: a separate reducer would have to re-own the MP charge, the cooldown, the hand-slot derivation and the empty-slot rejection, and would churn the reducer's name through four specs and the client bindings for no behaviour a player can see.
Defaulting an absent field to `damage` means the shipped cards are content that already says the right thing, and an author who forgets the field gets today's behaviour instead of a card that silently does nothing.
Rejecting the field on a passive card mirrors the existing rule in the other direction: a passive card is never cast, so a declared effect on one is a value nothing reads.
Catching two opposite mistakes in the same schema is what keeps the pair from drifting apart.

**Verification Description**
`content/cards.test.ts` accepts the shipped cards, none of which declare the field, accepts a synthetic active card that declares `taunt`, rejects a passive card that declares it, and rejects an unknown value.
The damage branch is the pre-existing behaviour, so the unit suite over `resolveHit` and the integration suite's casts that lower enemy HP pass unedited — inverting the branch fails them.
The taunt branch lives in the reducer, which the unit suite does not import: `spacetimedb/integration/cast.integration.test.ts` casts the shipped taunt card at an enemy and asserts that the enemy's HP did not move while the ledger row the cast wrote did.

## Relations

**Realizes**

- [SYS-002](SYS-002-server-resolves-damage-client-only-confirms-geometry.md)

**Related**

- [SYS-008](SYS-008-content-is-authored-as-json-validated-then-idempotently-seeded.md) — where the field is declared, validated and seeded
- [SW-062](SW-062-damage-enemy-identifies-the-card-by-the-callers-own-hand-slot.md) — how the cast finds the card the discriminator is read from
- [SW-075](SW-075-a-taunt-sets-the-casters-threat-twenty-percent-above-the-highest-threat-never-below-its-own-standing.md) — what the second value does
- [CON-039](CON-039-a-cast-from-an-unequipped-hand-slot-is-rejected-not-ignored.md) — shared and unchanged above the branch
- [CON-049](CON-049-a-taunt-deals-no-damage-to-the-enemy-it-provokes.md)

## Changes

- **2026-12-26** — The description now records that a taunt stamps the
  caller's combat clock, since the branch sits after the stamp.
  HP regen is gated on that stamp, so the choice is observable and belonged
  in the spec rather than only in the reducer's own comment.
