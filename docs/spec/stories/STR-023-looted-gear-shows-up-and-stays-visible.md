**Title**
Looted gear shows up in the bag, survives a reload, and is only announced once it is there

**Status**: done

**Business Value**
Gear is what a player fights for and loses on death.
A bag that hides it, or a message that announces an item nobody received, makes the game look as if it eats loot.

**Problem / Context**
Two separate faults add up to "I looted it four times and have it once".

After a page reload, the scene drops every item row that arrives before the character row, because it cannot tell yet whose it is.
With four Leather Caps in the bag, a reload showed an empty one, and a fifth pickup showed only that one.
The server still had all of them, and they still counted against the bag's capacity.
The character sheet, the weapon's reach and the maximum HP and MP read the same incomplete rows.

The pickup message is shown when the key is pressed, not when the server answers.
Three quick presses at four caps showed a message each time and picked up one, because all three asked for the same drop.

**Solution Approach**
When the living character becomes known, `GameScene` fills its item maps from the SDK's row cache and hands them to the inventory and the character sheet.
The row callbacks keep both up to date afterwards, as today.

Pickups wait for the result of the reducer call, which the SDK already returns as a promise.
A drop that has been asked for is skipped until the answer arrives, so the next press goes to the next drop.

No server code changes.

**Acceptance Criteria**

- With four identical items in the bag, reloading the page shows all four.
- After a reload with gear equipped, the character sheet, the maximum HP and MP and the weapon's reach are the same as before it.
- Pressing the pickup key four times quickly over four drops picks up all four and shows four messages.
- A pickup the server refuses shows that it failed and why, and never "added to bag".
- After death, the bag shows only the new life's items.

**Out of scope**

- Stacking identical items into one cell with a count.
- Row-level security on the item tables (`ARCH-001`).
- Showing the refusal of any other reducer call.
- Picking up everything in range with one key press.

## Relations

**Realizes**

- [SW-082](../specs/SW-082-the-bag-is-filled-from-the-row-cache-when-the-character-arrives.md)
- [SW-083](../specs/SW-083-a-pickup-is-announced-when-the-server-answers-one-request-per-drop.md)

**Related**

- [SYS-001](../specs/SYS-001-equip-gear-to-change-combat-stats.md) — the equipped rows a reload must not lose sight of
- [SW-077](../specs/SW-077-doll-layers-are-the-base-body-plus-worn-items-sorted-by-depth.md) — already works around the same arrival order for the drawn outfit
- [CON-006](../specs/CON-006-duplicate-drops-are-intentional-never-deduplicated.md) — why several identical items are normal
