**Title**
A heal cast lands on characters, clamps to missing HP, and stamps no combat clock

**Lens**: SW

**Status**: active

**Description**
Content may declare a third `effectKind`, `heal`, beside `damage` and `taunt`, on an active card.
`content/validate.ts` accepts it and rejects a heal card whose `basePower` is not positive, the mirror of the rule that rejects a taunt carrying power: a heal that heals nothing is the same authoring mistake caught from the other side.
A shipped card with `effectKind: "heal"` and `minLevel: 1` exists, so the path is reachable from a fresh life.

`damage_enemy` refuses a card that declares `heal`, and the new `heal_characters` reducer — `{ handSlot, characterIds }` — refuses every card that does not.
A cast through the wrong door is a desynchronised client, so it is rejected outright rather than resolved as a no-op, and it is rejected before the cooldown is stamped or the MP is charged: a refused cast changes nothing.

The client picks the door from the card it already holds in the slot: a descriptor built from a `Heal` row names the characters its shape covered and calls `heal_characters`, every other descriptor names enemies and calls `damage_enemy`.
The caster is a character in its own shape, so a heal aimed at the caster is the same cast as a heal aimed at anybody else, with no self-targeting branch on either side.
The geometry stays the client's and the resolution stays the server's, as `ARCH-003` requires of a hostile cast: the client says who was reached, and the server decides what each of them receives.
Both doors take the card from the caller's own hand slot, never from an argument, so the walk, the empty-slot rejection, the cooldown gate and the whole-cast MP charge are one shared preamble owned by one private helper rather than two copies of the same four checks.

`heal_characters` resolves each named character once, however many times the list repeats it, and per target:
a character that is not alive is skipped, so permadeath is not undone by a heal;
a character in a different zone from the caster is refused, the way `damage_enemy` refuses an enemy in another zone;
the amount is [SW-009](SW-009-resolve-heal-scales-power-by-level-and-healing-boost.md)'s `resolveHeal` with the caster's own effective stats and level, never the target's;
and the write is clamped to that target's missing HP, so `currentHp` never exceeds `maxHp` and a character already at full health is left exactly where it is.

A heal stamps nothing.
Neither the caster's `lastCombatAt` nor any `lastHpRegenAt`, on the caster or on any target, moves.
Taunts stamp because provoking an enemy is combat, and healing is not an attack: stamping it would push out a support character's own HP-regen window as the price of doing the job, which is the punishment the issue this spec answers called out.

**Rationale**
Healing has no door of its own because `card_definition` had one verb: deal damage in a shape.
The discriminator that opened the second verb, `taunt`, deliberately stayed inside `damage_enemy`, and its rationale rejected a second reducer on the grounds that one would have to re-own the MP charge, the cooldown, the hand-slot derivation and the empty-slot rejection.
Those objections are answered rather than ignored: the preamble is now a helper both doors call, so it is owned once, and the reason a second reducer is needed at all is not a third value on the same target set but a different target set — `damage_enemy` names enemies and `heal_characters` names characters, and no argument added to the first could express a cast whose targets are the party rather than the opposition without changing a published wire signature every existing client calls.

Refusing a card at the wrong door rather than ignoring it follows the rejection convention the empty-slot and cooldown gates already use.
A client that casts a heal through `damage_enemy` and sees nothing happen cannot tell whether the cast landed, the target was out of range, or the card is broken; a named rejection says which, and the MP the client believes it spent is still there to spend on the retry.

Skipping a dead target rather than refusing it is the same quiet skip `damageEnemy` gives an enemy that died between the hit and the transaction: the race is ordinary, the cast has still been paid for, and refusing would make a healer's own area heal fail because one party member already fell.
The zone check is the exception, and refuses: an out-of-zone target means the client and the server disagree about where anybody is, which is a desync to surface, not a target to drop.

The clamp is a pure function beside `resolveHeal` rather than arithmetic in the reducer, because the question it answers — how much of this heal actually lands — is a rule about HP bounds and belongs where the other combat rules are, testable without a database.
Clamping to missing HP rather than to `maxHp` keeps `currentHp` an honest bar: a heal landing on a character at 95 of 100 must write 100, not 124, and a heal landing on a full character must write nothing at all.

Not stamping the combat clock is the one place this spec parts company with the taunt branch it sits beside.
A taunt stamps because provoking an enemy is combat, and the taunter is in the fight whether or not it dealt damage.
A healer is also in the fight, but the HP-regen window exists to stop a character regenerating while hits are landing on it, and a heal lands on nobody — stamping would spend the support role's own recovery time on every cast, which is exactly the penalty the open question in the issue asked about.
The regen schedule itself, and the death rule a heal cannot reverse, are untouched.

**Verification Description**
`content/cards.test.ts` accepts a synthetic active card declaring `heal`, accepts the shipped heal card, and rejects a heal card whose `basePower` is zero or negative, naming the card and the field.

`spacetimedb/src/rules/combat.test.ts` unit-tests the clamp as a pure function: a heal smaller than the missing HP lands in full, a heal larger than the missing HP lands on exactly the missing HP, a character at full health is left alone, and a current HP already at or above `maxHp` lands nothing rather than a negative.

`spacetimedb/integration/heal.integration.test.ts` runs against a live published module: a second character's cast raises a wounded character by exactly the number `resolveHeal` predicts for the caster's level and stats, a heal aimed at a character with less missing HP than the amount leaves it at `maxHp` and not one point above, a dead character stays at zero HP and dead, and a cast through the wrong door is refused with no MP and no HP moved.

## Relations

**Realizes**

- [SYS-002](SYS-002-server-resolves-damage-client-only-confirms-geometry.md)

**Related**

- [SW-009](SW-009-resolve-heal-scales-power-by-level-and-healing-boost.md) — the amount this cast writes
- [SW-062](SW-062-damage-enemy-identifies-the-card-by-the-callers-own-hand-slot.md) — the walk both doors share
- [SW-074](SW-074-the-effectkind-discriminator-decides-what-a-cast-does-and-absent-means-damage.md) — the discriminator, amended for the third value
- [SW-085](SW-085-a-card-cooldown-is-enforced-by-the-server-against-its-own-clock.md) — the gate this door runs as well
- [CON-039](CON-039-a-cast-from-an-unequipped-hand-slot-is-rejected-not-ignored.md) — the empty-slot rejection the shared preamble keeps
- [CON-040](CON-040-a-cast-the-caller-cannot-pay-for-is-rejected-whole-and-its-mp-is-deducted-with-its-damage.md) — the whole-cast MP charge the shared preamble keeps
- [SYS-006](SYS-006-death-destroys-gear-and-un-attuned-cards-keeps-only-what-was-attuned.md) — what a heal does not reverse
- [SYS-008](SYS-008-content-is-authored-as-json-validated-then-idempotently-seeded.md) — where the third value is declared and validated
- [SYS-016](SYS-016-characters-recover-hp-and-mp-out-of-combat.md) — the schedule a heal deliberately does not push out
- [ARCH-003](ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md) — the geometry half, still the client's, for friendly casts too

## Changes

- **2026-12-31** — Set active: the fix for GitHub issue #133 began, server side first.
  The spec was authored with that half and carried no change history of its own until this entry.
- **2026-12-31** — Added the client's side of the door.
  The server door shipped first, so no player could reach it: the cast path resolved enemies in the shape and called `damage_enemy` whatever the card said, which a heal card is refused for.
  A descriptor now carries which door its card belongs to, and the heal branch names characters instead.
  Nothing the server does changed.
