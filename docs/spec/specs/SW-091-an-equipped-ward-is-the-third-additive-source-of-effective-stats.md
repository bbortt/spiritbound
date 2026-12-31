**Title**
An equipped ward is the third additive source of effective stats, beside race base and gear

**Lens**: SW

**Status**: active

**Description**
A character's effective stats are the race base, plus every equipped item's modifiers, plus the modifiers of every ward in a passive slot.
Wards use the same field-by-field addition as items, with no percentages and no order of precedence.
Only a card that is a ward, sits in a passive slot and still exists counts.
A triggered passive adds nothing, and a definition row without modifiers counts as zero.
Merge level does not change what a ward adds.

The modifiers are read from the `card_definition` row on the server and on the client.

**Rationale**
The design names three sources, and one sum for all of them means mitigation, HP, regeneration and the displays pick wards up without a rule of their own.
Reading the row and not the content file keeps an open browser tab in step with the server, as `ARCH-018` requires for values that affect the game.
The column is optional and defaults to unset, because SpacetimeDB adds a column to a table that already holds rows only when it has a default.

**Verification Description**
A unit test sums race base, an item and a ward that share a field and expects all three in the total, on the server's function and on the client's copy.
An integration test equips a ward, takes a real enemy hit, and expects it to be weaker than the same hit without the ward.

## Relations

**Realizes**

- [SYS-007](SYS-007-the-hand-is-a-spirit-level-gated-card-loadout.md)

**Related**

- [SW-004](SW-004-effective-stats-stack-race-base-with-gear-additively.md) — the sum this extends
- [SW-003](SW-003-gear-change-rescales-current-hp-mp-proportionally.md) — what happens to current HP and MP when a ward changes the maximum
- [ARCH-002](ARCH-002-client-effective-stats-is-a-hand-synced-duplicate.md) — the client's copy
- [ARCH-018](ARCH-018-the-client-reads-effect-themes-from-the-content-file-not-a-column.md)

## Changes

- **2026-12-31** — Set active: implementation of STR-026 began.
  The owner approved the spec with its story, so it now generates a traceable to anchor against.
