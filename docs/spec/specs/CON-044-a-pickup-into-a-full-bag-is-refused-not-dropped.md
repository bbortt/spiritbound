**Title**
A pickup into a full bag is refused, not dropped

**Lens**: CON

**Status**: active

**Description**
`pickupItem` refuses when the character is already carrying as many items as
their bag has slots.
The refusal is an error the caller sees, and the ground drop is left where it
is — it is not deleted, not replaced, and not silently swallowed.
The drop goes on despawning on its own 60-second clock, so a bag freed in time
can still collect it.

What counts against the capacity is the item instances the character is not
wearing.
Worn gear is still an `item_instance` row — equipping moves nothing between
tables — but it is on the character rather than in their bag, and counting it
would let a full set of armour fill a starting bag on its own.

The capacity binds pickups only.
`unequipItem` is deliberately not gated by it, so a character with a full bag
can still take their gear off and will read over capacity until they equip
something again.
The alternative is a soft-lock: nothing in the game can discard an item — the
only `item_instance` deletion is permadeath — so refusing the unequip would
leave a full-bagged character unable to change gear until they died.
A number that reads `11/10` for as long as the player chooses is a smaller
problem than a character who cannot undress.

**Rationale**
The alternative failures are both worse than a refusal.
Deleting the drop to make the call succeed destroys an item the player was
reaching for, in a game where the gear is already lost on death and a drop is
the only way to get more.
Letting the pickup through past the capacity makes the capacity cosmetic, and
with it the marks spent on rows.

Leaving the drop on the ground also keeps the decision with the player: the
answer to a full bag is to equip something, or to buy a row with the marks the
same kills paid (`SW-068`), both of which are done from the panel the refusal
sent them to.

**Verification Description**
A unit test over `hasRoomForOne` at the boundary: room at one below capacity,
none at capacity, and none above it.
The client asks that same function, so a bag it already knows to be full is
reported without a request; any other refusal is shown with the server's reason
(`SW-083`).

The live refusal is checked by hand rather than by the integration suite.
Filling a bag through real drops costs roughly fifty kills of drop luck at the
shipped gear chance, which is both slow and flaky in a suite that shares one
database — and nothing can shrink a bag to meet the test halfway.
The observable check is that a bag filled to its starting ten refuses the next
pickup with "Bag is full", the drop is still on the ground afterwards, and
equipping one of the ten lets the same pickup through.

## Relations

**Related**

- [SW-068](SW-068-a-bag-row-costs-marks-and-the-price-climbs-with-each-row-bought.md) — the capacity this enforces, and how it is widened
- [SW-018](SW-018-ground-drops-despawn-in-60s-and-need-80px-to-pick-up.md) — the pickup this refuses, and the clock the drop keeps

## Changes

- **2026-12-27** — The verification description no longer says a refused pickup is invisible to the player: since `SW-083` the message follows the server's answer.
  The constraint itself is unchanged.
