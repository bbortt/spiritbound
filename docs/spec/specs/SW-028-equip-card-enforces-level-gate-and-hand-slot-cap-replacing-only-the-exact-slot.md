**Title**
equipCard enforces the character level gate and hand-slot cap, replacing only an exact slot match

**Lens**: SW

**Status**: active

**Description**
`equipCard` rejects (via `SenderError`) if: the card isn't owned by the
caller, the card definition's `minCharacterLevel` exceeds the character's
own level, or — only when no card already occupies the exact `(slotType,
slotIndex)` pair being targeted — the hand already holds
`computeHandSlots`'s cap for that type.
If a card already occupies that
exact slot+index, it's replaced in place (deleted then re-inserted)
regardless of the cap, since the total count doesn't change.

It also rejects a card whose definition already sits in any other slot, naming the slot that holds it.
The server compares across the whole hand rather than within one slot type; a definition belongs to exactly one type, so the two are the same set in practice, and the wider check cannot be wrong.
The collection panel applies the same rule before offering the action, so a held definition renders locked with the reason rather than as a live Equip button whose click the server silently refuses.
That covers both the same physical card in two slots and two separate copies of the one card: the comparison is by `cardDefId`, reached through each slot's `card_instance`, and a slot whose instance has been sacrificed resolves to no definition rather than matching anything.
The slot being replaced is excluded from the comparison, so re-equipping a card where it already sits stays an ordinary in-place replacement.

It also rejects a card whose own type is not the type of the slot, so an active card cannot sit in a passive slot nor a passive card in an active one.

**Rationale**
The level gate keeps a low-level character from wielding cards past its
own combat-stat curve even if the Hand has room.
The exact-slot-replace-
bypasses-cap behavior mirrors the Equipment system's identical same-slot
swap rule ([SW-002](SW-002-equip-auto-replaces-same-slot-ordinal-occupant.md))
for a consistent "swapping never needs a separate unequip step" feel.

A card in the hand twice was never intended, and nothing rejected it: the slot check only ever looked at the slot being targeted.
One physical `card_instance` in two slots is incoherent on its own terms — a card is an object the character holds, not a template — and two copies of one card would buy a second hand slot's worth of casts from a card balanced for one.
The rule is also what lets the cooldown in [SW-085](SW-085-a-card-cooldown-is-enforced-by-the-server-against-its-own-clock.md) be keyed by definition: with at most one slot per definition, the server's one row per card and the client's one timer per slot describe the same thing.

The type check became necessary with wards: they add stats while they are held, so ten active slots filled with wards by a modified client would be ten times the protection.

**Verification Description**
A unit test with a full active hand asserts equipping into a new slot
index is rejected while equipping into an already-occupied index still
succeeds; a test with a card whose `minCharacterLevel` exceeds the
character's level asserts rejection regardless of hand-slot availability.

`spacetimedb/integration/cast.integration.test.ts` equips the already-equipped card into a second, free slot against a live module and asserts the rejection names the slot that holds it, leaving the card in exactly one slot; a second case asserts re-equipping it into its own slot still succeeds.
Those drive the same `cardDefId` comparison a second _copy_ would, but with one instance rather than two — a two-copies case would need a second farm of the same slug, which the drop-luck budget makes unreliable, so it is covered by the comparison being on the definition rather than on the instance.

`client/src/cardEquipDecision.test.ts` unit-tests the panel's half: a held definition blocks, a different definition into a free slot does not, an absent definition id never blocks, and `heldDefinitions` counts only the asked-for slot type and only instances this character owns.

The ward integration test asserts that a ward is refused from an active slot.

## Relations

**Realizes**

- [SYS-007](SYS-007-the-hand-is-a-spirit-level-gated-card-loadout.md)

**Related**

- [SW-002](SW-002-equip-auto-replaces-same-slot-ordinal-occupant.md)
- [SW-085](SW-085-a-card-cooldown-is-enforced-by-the-server-against-its-own-clock.md) — the per-definition cooldown this rule is what makes sound

## Changes

- **2026-12-28** — The description gains a rejection it always should have
  had: a card whose definition is already in the hand.
  Nothing enforced it before, so one `card_instance` could occupy two slots
  at once and two copies of a card could each hold their own — neither of
  which the hand was ever meant to allow.
  The gap became load-bearing when SW-085 began keying a cooldown by card
  definition, which only matches the client's per-slot timer while a
  definition occupies at most one slot.
  Nothing else about the level gate, the cap, or the exact-slot replacement
  changes.
- **2026-12-31** — Added the check that a card's type matches its slot (STR-026).
  The description already said that a definition belongs to exactly one type, but nothing compared that type with the slot.
