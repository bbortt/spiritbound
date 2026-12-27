**Title**
The collection panel only offers an equip that works, and never overwrites a card

**Status**: done

**Business Value**
Changing the Hand is the main decision a player makes between fights.
Today the panel can offer a card the character is too low-level for and then do nothing, which reads as a bug, or put a new card over one the player wanted to keep.

**Problem / Context**
The server refuses a card whose minimum level is above the character's (`SW-028`).
The collection panel does not know the character's level, so its Equip button stays enabled, the refusal is never shown, and the open slot beside it suggests the card should fit.
A level 3 player holding Lantern Ward, which needs level 4, sees exactly that.

The panel also chooses the slot by counting the equipped cards of that type.
That is only right while the used slots have no gap.
With cards in active slots 1 and 2, unequipping slot 1 and equipping a third card targets slot 2, and the server replaces the card there, as it should for an exact slot match.

**Solution Approach**
One plain function decides what the panel can do with an unequipped card: equip it into a named slot, or refuse with a reason.
It takes the character level, the spirit level, the card and the equipped cards, so it can be unit-tested outside the DOM, as `decideEquipAction` already is for items.
The button, the message and the click all read that one decision.

`GameScene` passes the character's level to both collection panels, as it already does for the inventory.
No server rule changes.

**Acceptance Criteria**

- At character level 3, selecting Lantern Ward shows a disabled Equip button and "Needs character level 4 (you are 3)".
- Reaching level 4 with the panel open enables the button without reselecting the card.
- With cards in active slots 1 and 2, unequipping slot 1 and equipping a third card puts it in slot 1 and leaves slot 2 alone.
- The same holds for passive slots.
- Both the collection panel and the spirit panel behave this way.
- A card below its level can still be attuned, unattuned and sacrificed as before.

**Out of scope**

- What an equipped passive does (issue #132).
- Choosing a slot by hand, or reordering the Hand.
- Swapping a card in while the Hand is full; the player still unequips one first.
- Showing refusals from the server in general.
- Items missing from the bag after a reload, and the pickup message that appears before the server has answered.

## Relations

**Realizes**

- [SW-080](../specs/SW-080-a-card-above-the-characters-level-renders-locked-and-names-the-level.md)
- [SW-081](../specs/SW-081-equipping-a-card-fills-the-lowest-empty-hand-slot.md)

**Related**

- [SYS-007](../specs/SYS-007-the-hand-is-a-spirit-level-gated-card-loadout.md) — the loadout this panel edits
- [SW-028](../specs/SW-028-equip-card-enforces-level-gate-and-hand-slot-cap-replacing-only-the-exact-slot.md) — the server rule; unchanged
- [STR-007](STR-007-hand-card-management.md) — the story that built the panel
