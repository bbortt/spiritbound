**Title**
The bag and worn gear are filled from the row cache when the character arrives

**Lens**: SW

**Status**: active

**Description**
When the local living character's row arrives, on connect or at the start of a life, the client replaces its item instances and equipped items with every cached row that belongs to that character.
The inventory, the character sheet and everything computed from worn gear use the result at once.

The outcome does not depend on whether the character, the instances or the equipped rows arrive first.
Rows that arrive later are added or removed one by one, as today.
Nothing from an earlier life or from another player's character is kept.

**Rationale**
Character and item rows come from separate subscriptions, so their order is not fixed.
A callback that discards a row it cannot attribute yet loses it for the whole session, because the SDK reports each row only once.

Merging the subscriptions was rejected: they are separate so that a failure in one does not stop movement and combat.
Holding back unattributed rows was rejected too, because it would copy what the SDK's cache already stores.

**Verification Description**
The selection of a character's rows is a plain function.
Unit tests assert that it returns all rows of the character, including several of the same item, and none of another character's.
A browser check loots four identical items, equips one more, reloads, and sees the same bag, character sheet and maximum HP and MP; it then dies and sees only the starter weapon.

## Relations

**Realizes**

- [SYS-001](SYS-001-equip-gear-to-change-combat-stats.md)

**Related**

- [ARCH-001](ARCH-001-item-tables-public-with-client-side-ownership-filter.md) — why the client filters by owner at all
- [SW-026](SW-026-death-always-destroys-gear-and-a-spiritless-account-loses-every-card.md) — what a new life must not show
- [SW-077](SW-077-doll-layers-are-the-base-body-plus-worn-items-sorted-by-depth.md) — reads the same cache for the drawn outfit

## Changes

- **2026-12-27** — Set active: implementation of STR-023 began.
