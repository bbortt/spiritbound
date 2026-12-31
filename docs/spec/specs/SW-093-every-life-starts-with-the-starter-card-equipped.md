**Title**
Every life starts with the starter card equipped in the first active slot

**Lens**: SW

**Status**: active

**Description**
`startLife` puts one `ember-strike` into active slot 0 of the new character, on every life and whatever else the account owns.
If a copy survived the last death, that copy is equipped with its merge level and attunement, and no second one is granted.
Otherwise a new one is granted, not attuned.

Other surviving cards stay in the collection, and the player equips them at a spirit.
If the card's definition is not seeded, the life still starts, without a card.

**Rationale**
Cards belong to the account, and death destroys every card that is not attuned.
The grant used to depend on the account owning no cards at all, so a player who attuned another card lost the starter card for good and began the next life with an empty hand, worse off than a player who attuned nothing.
The starter weapon is already granted on every life for the same reason ([SW-056](SW-056-every-life-starts-with-the-starter-weapon-equipped.md)): a returning player is poor, not helpless.

Granting a second copy beside a surviving one was rejected, because each death would then add a card to sacrifice for bond XP.

**Verification Description**
An integration test covers three deaths: with nothing attuned, with another card attuned, and with the starter card attuned.
Each time, the next life has exactly one `ember-strike`, equipped in active slot 0.
In the second case the attuned card is still owned, and in the third the card is the same instance as before.

## Relations

**Realizes**

- [SYS-007](SYS-007-the-hand-is-a-spirit-level-gated-card-loadout.md)

**Related**

- [SW-056](SW-056-every-life-starts-with-the-starter-weapon-equipped.md) — the same rule for the starter weapon
- [SW-022](SW-022-only-attuned-cards-survive-consuming-a-rarity-slot-each.md) — what is left for the next life to start from

## Changes

- **2026-12-31** — Set active: the fix for GitHub issue #179 began.
  The owner approved the spec, including that a surviving copy is reused.
