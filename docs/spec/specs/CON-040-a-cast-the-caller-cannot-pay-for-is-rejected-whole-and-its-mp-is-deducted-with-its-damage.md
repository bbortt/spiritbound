**Title**
A cast the caller cannot pay for is rejected whole, and its MP is deducted once, in the same transaction as its damage

**Lens**: CON

**Status**: active

**Description**
A cast is one `damageEnemy` call: a hand slot and the list of enemy ids the client confirmed the cast connected with.
The reducer resolves the card from the caller's own slot
([SW-062](SW-062-damage-enemy-identifies-the-card-by-the-callers-own-hand-slot.md)),
then:

- If the caller's `currentMp` is below the card's `mpCost`, the call throws a `SenderError` and changes nothing.
  No enemy loses HP, no MP is deducted, no XP, drop or combat stamp is written.
- Otherwise `mpCost` is deducted from `currentMp` exactly once, and damage is applied to every listed enemy, all in the one transaction.
  The deduction is never repeated per enemy, so a cone or circle that hits three enemies costs one `mpCost`, not three.
- A rejection anywhere in the call — including the cross-zone rejection a listed enemy can raise — rolls the whole cast back, MP included.
  A cast is never half-applied.
- The deduction restamps `lastMpRegenAt` to the transaction's timestamp.
  An idle character at full MP keeps an hour-old stamp
  ([SW-058](SW-058-each-resource-carries-its-own-paid-up-to-stamp.md)),
  and spending without restamping would let the next regen tick pay that whole stale window back, refunding the cast.
- The bare weapon swing (`handSlot` of `-1`) has no card and costs no MP.
- A list naming the same enemy more than once damages it once.
  Without this a client could buy several hits on one enemy for one `mpCost`.

An **empty** enemy list is a cast that connected with nothing.
It still costs `mpCost` and applies no damage, writes no combat stamp and drops nothing.
The cost is paid for casting, not for connecting: the client gates the cast on `currentMp` at the moment the key is pressed, before it knows whether anything is in the shape, so charging only on a hit would make the gate and the sink disagree about when MP is spent.
That gate counts the casts it has already sent and the subscribed row has not answered yet, and gives the count back when a cast is refused, since a rejected call writes no row to settle it against.
The count is cleared by any row for that character, so the guarantee holds while the round trip is shorter than the card's cooldown; on a slower link than that an unrelated row can settle a cast's count early, and the client is back to gating on a stale number.
The row is one round trip old, so without that a second cast inside the same window passes a gate reading MP this reducer has already spent, and the client plays a cast the reducer then throws away — effect, enemy flash, camera shake and cooldown, for nothing.
A whiff that was free would also make every area card a free probe.
The client therefore sends the call for every card cast, empty list included; a bare swing with an empty list is a no-op.

Cooldown is not enforced server-side by this spec.
It stays client-side, as it is today.

**Rationale**
Every card's `mpCost` is a single number shown once in the HUD, but the client used to send one `damageEnemy` call per enemy a cast hit, so a cast had no server-side identity.
Charging per call would bill a three-enemy cone three times and could reject the third call after the first two had already dealt damage.
A client-supplied cast id would let one id cover unlimited enemies and be paid once; a per-slot timestamp infers cast identity from timing and races.
Making the cast one call puts the check, the deduction and the damage in one transaction, with no new column and no new trust in the client.

This does not widen the trust the client already has.
[ARCH-003](ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md) has the client assert which enemies a cast connected with; a list of ids is that same assertion, batched.
The server validates no geometry, as that spec requires.

**Verification Description**
Integration tests against a published module:

- A character with less MP than the card costs casts and is rejected; the enemy's HP and the character's `currentMp` are both unchanged.
- A character with enough MP casts; `currentMp` drops by exactly `mpCost` and the enemy's HP drops, observed together.
- A cast listing several enemies lowers `currentMp` by one `mpCost`, not one per enemy, and lowers every listed enemy's HP.
- A cast listing the same enemy twice lowers `currentMp` by one `mpCost` and deals one hit's damage.
- An empty list lowers `currentMp` by `mpCost` and changes no enemy.
- A bare swing leaves `currentMp` unchanged.
- A cast that spends MP on a character whose `lastMpRegenAt` is old restamps it, so the cost is not refunded by the next tick.

## Relations

**Realizes**

- [SYS-002](SYS-002-server-resolves-damage-client-only-confirms-geometry.md)

**Related**

- [SW-062](SW-062-damage-enemy-identifies-the-card-by-the-callers-own-hand-slot.md)
- [SW-063](SW-063-one-cast-controller-per-active-hand-slot-built-from-the-equipped-rows.md)
- [SW-058](SW-058-each-resource-carries-its-own-paid-up-to-stamp.md)
- [CON-037](CON-037-regen-only-adds-inside-a-living-characters-headroom.md)
- [CON-039](CON-039-a-cast-from-an-unequipped-hand-slot-is-rejected-not-ignored.md)
- [ARCH-003](ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md)

## Changes

- **2026-12-30** — Said that the client's gate counts casts the subscribed row
  has not answered yet.
  The reducer's own behaviour is unchanged: it already
  rejected a cast the caller could not pay for.
  What changed is that the client
  stops showing such a rejected cast as though it connected.
