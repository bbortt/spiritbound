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
The one card each life does grant is deliberately left sacrificeable, for 20 bond XP like any other common.
Sacrificing it before dying is therefore a per-life income, and that is accepted: a kill drops a card a quarter of the time and six in ten of those are common, so farming drops pays the same 20 XP without costing a life, and the curve asks about 4 500 commons for spirit level 30.
What makes bond XP cheap is the trust boundary, not this card ([ARCH-007](ARCH-007-hand-changes-only-at-a-spirit-is-enforced-client-side-only.md) and the public reducers it names are where that is answered), and gating the grant again is what lost the starter card for good in the first place.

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
- **2026-12-31** — Recorded that the granted card stays sacrificeable on purpose.
  A review of the fix asked whether the per-life grant should be worth no bond XP.
  It should not: card drops already pay the same 20 XP without a death, so the route it closes is the expensive one, and re-gating the grant is the bug this spec exists to fix.
