**Title**
A card cooldown is enforced by the server against its own clock

**Lens**: SW

**Status**: active

**Description**
`damageEnemy` rejects a cast whose card is still cooling, and stamps the one it lets through.
The clock is the server's: a `card_cooldown` row per character per card definition carries `lastCastAt`, and the window is the card definition's `baseCooldown` read at the moment the gate runs.

The gate is keyed by the card _definition_, not by the equipped row and not by the instance.
An `equipped_card` key would be reset by unequipping and re-equipping, and an instance key by swapping in a second copy of the same card; both are ordinary reducer calls, so either would leave the gate as advisory as the client's own timer.

The definition key can only agree with the client's one-timer-per-slot display because a definition occupies at most one slot: [SW-028](SW-028-equip-card-enforces-level-gate-and-hand-slot-cap-replacing-only-the-exact-slot.md) rejects a card already in the hand.
The two rules hold each other up — allow a card into two slots and this key begins refusing a bar the client draws as ready.

One gap remains, and it is the client's to close.
`GameScene` keys a cast controller by slot index, with a signature that does not include the card, so unequipping a card and equipping it again inside its own cooldown hands back a ready bar while the row still refuses — and the refusal is swallowed, because a failed reducer only reaches `console.error`.
The hand can only be changed at a spirit, which is what keeps the gap narrow rather than routine.

Only `lastCastAt` is stored, never a ready-at instant, so a content change to the cooldown applies to a card already in flight rather than only to the cast after next.
A card this character has never cast has no row, which is ready rather than an error: the first cast writes the row.
A card whose cooldown is not positive is always ready, so content may ship a card with no cooldown without it reading as "cooling for 0 s"; a rejection is likewise rounded up to a tenth, so it never reports 0 either.
The rows are deleted when the character dies, alongside its hand — nothing else removes them, and a character id is never reused.

A re-cast is honoured up to `CAST_COOLDOWN_GRACE_MICROS` — 100 ms — early.
The client starts its own timer when it fires, so the server sees each cast one network hop later, and the jitter between two hops can land an honest re-cast marginally inside the window.
The grace is well under the shortest shipped cooldown of 1.2 s, so it can never compound into an extra cast: a client spamming at the limit is held to one cast per cooldown minus the grace, never to two.

The rejection is a `SenderError` naming the card and the remaining time, not a quiet return, and it is resolved ahead of the MP check so that a cast the cooldown refuses is never charged for.
The bare weapon swing — hand slot `-1`, which names no card — is not gated here; it carries no `cooldownSeconds` to gate against.

**Rationale**
`baseCooldown` was seeded onto every card definition and read only by the client.
`castSlots.ts` built a timer from it and `CollectionPanel.ts` displayed it, while the cast reducer gated on MP and zone alone — so the cooldown was a drawing of a rule rather than the rule.
Any client that did not run that timer could fire a card as fast as the MP pool allowed, which made every balance argument resting on a cast rate unfounded, and `ARCH-003` — the server as sole authority on what a cast costs — untrue of the one cost a player actually feels.

The gap was not visible from the spec corpus, which is why it survived: a cooldown sits in `cards.json` beside the MP cost, so a spec reaching for a safety bound finds it there and has no reason to doubt it.
`SW-084` was written that way, claiming a taunt's forced-target window could never be held continuously because the window is shorter than the card's own cooldown — true only of a client that chose to obey it.
With this gate the claim holds against any client, which is why `SW-084` is amended rather than left resting on the MP pool alone.

A grace window rather than an exact comparison is the one deliberate concession.
Enforcing to the microsecond would drop honest inputs on a jittery link — the player's own bar reads ready, the cast vanishes, and nothing explains it — so the gate trades a bounded sliver of the window for inputs that behave the way the bar says they will.

**Verification Description**
`spacetimedb/src/rules/combat.test.ts` unit-tests the decision as a pure function: no prior cast, a cast exactly at the boundary, one inside the window, one inside the grace, one outside it, and a non-positive cooldown — plus the fractional `f32` cooldown that `BigInt` would reject untruncated.

`spacetimedb/integration/cast.integration.test.ts` drives a live module the way a client ignoring its own timer would: it casts the same card twice with no wait and asserts the second is rejected whole — the enemy's HP and the caster's MP both unchanged — then casts again after the cooldown has elapsed and asserts that one connects, and finally swings bare twice in succession to show the ungated path is not caught by the gate.
The `card_cooldown` row is not read back, because the table is private; the stamp is asserted through the rejection and the later success it produces.

## Relations

**Realizes**

- [ARCH-003](ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md)

**Related**

- [CON-039](CON-039-a-cast-from-an-unequipped-hand-slot-is-rejected-not-ignored.md) — the rejection convention this follows, and why an early cast is not swallowed
- [CON-040](CON-040-a-cast-the-caller-cannot-pay-for-is-rejected-whole-and-its-mp-is-deducted-with-its-damage.md) — the other cost gate on the same reducer, which this one is resolved ahead of
- [SW-063](SW-063-one-cast-controller-per-active-hand-slot-built-from-the-equipped-rows.md) — the client-side timer this becomes the authority behind
- [SW-084](SW-084-a-taunt-forces-its-target-for-a-window-ahead-of-every-other-rule-and-only-while-that-target-is-eligible.md) — the window whose bound this makes true of any client, not only a cooperating one
- [SW-028](SW-028-equip-card-enforces-level-gate-and-hand-slot-cap-replacing-only-the-exact-slot.md) — the one-slot-per-definition rule this key depends on
