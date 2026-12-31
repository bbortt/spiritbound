**Title**
An equipped ward protects the character that holds it

**Status**: done

**Business Value**
Three of the shipped cards are wards, and equipping one changes nothing.
Active cards are what a player presses, and wards are what a character is, so without them a Hand is only half a build.

**Problem / Context**
`passiveKind` is authored, validated and seeded, and nothing reads it at runtime (GitHub issue #132).
Effective stats have two sources, the race base and gear, while the design names wards as the third.
The passive slots at the bottom of the screen also stay empty when a card is equipped in them.

Two gaps in the Hand's reducers were harmless while passives did nothing, and stop being harmless now.
`equipCard` never compares a card's type with the slot's type, so a modified client could stack wards in the ten active slots.
`sacrificeCard` can destroy an equipped card without rescaling HP and MP.

**Solution Approach**
A ward declares `stats` in `content/cards.json`, in the shape items already use.
The seeder writes them to a new optional column on `card_definition`, because values that affect the game reach the client through the subscribed row (`ARCH-018`).
Server and client add the equipped wards to the same additive sum as gear.
Every reducer that changes the Hand goes through the proportional HP and MP rescale that gear changes use.

First-pass numbers, for the ability-balancer to own in `docs/BALANCE.md`:

| Card         | Rarity   | Level | Stats                         |
| ------------ | -------- | ----: | ----------------------------- |
| Spirit Ward  | common   |     1 | `physicalDef` 3, `magicDef` 3 |
| Lantern Ward | common   |     4 | `maxHp` 20                    |
| Tithe Ward   | uncommon |    10 | `physicalDef` 8, `maxHp` 15   |

Each is well below a piece of armor of its rarity, because an attuned ward survives death and gear does not.
Every enemy hit is physical today, so a ward with `magicDef` alone would still do nothing.

**Acceptance Criteria**

- Equipping a ward changes the stats it declares, in the character sheet and in the damage of a real enemy hit.
- Unequipping, replacing or sacrificing it takes the change back, and current HP and MP keep their share of the maximum.
- A ward above the spirit's rarity ceiling still cannot be equipped.
- A card is rejected from a slot of the other type.
- The passive slots at the bottom of the screen name the cards they hold, and the character sheet lists each contributing ward.
- The player guide shows a ward's stats instead of a base power that nothing uses.
- A unit test covers the three-source sum, and an integration test reads the reduced damage of a real hit.

**Out of scope**

- Triggered passives, which need events and conditions of their own.
- Merge-level effects on wards.
- Wards with drawbacks, sets, or bonuses in percent.

## Relations

**Realizes**

- [SW-091](../specs/SW-091-an-equipped-ward-is-the-third-additive-source-of-effective-stats.md)
- [SW-092](../specs/SW-092-the-hud-and-the-character-sheet-name-the-equipped-passive-cards.md)
- [CON-053](../specs/CON-053-every-ward-declares-a-stat-and-no-other-card-does.md)

**Related**

- [SW-003](../specs/SW-003-gear-change-rescales-current-hp-mp-proportionally.md) — widened to card changes
- [SW-004](../specs/SW-004-effective-stats-stack-race-base-with-gear-additively.md) — gains the third source
- [SW-028](../specs/SW-028-equip-card-enforces-level-gate-and-hand-slot-cap-replacing-only-the-exact-slot.md) — gains the slot type check
- [SYS-010](../specs/SYS-010-spirit-level-caps-the-card-rarity-a-player-can-hold-at-all.md) — unchanged
