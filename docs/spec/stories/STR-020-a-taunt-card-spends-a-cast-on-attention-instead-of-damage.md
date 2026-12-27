**Title**
A taunt card spends a cast on attention instead of damage

**Status**: active

**Business Value**
The threat ledger lets damage decide who an enemy fights, and the story that delivered it recorded taunts as deliberately out of scope for that work.
Without a taunt, the character built to hold an enemy has no way to do it on purpose: it can only out-damage everyone else, which is the damage dealer's job wearing a tank's stats.
Two characters doing different jobs is the premise of every encounter the design wants, and the tank's half of that premise is currently a number it happens to produce rather than a decision it can make.
A taunt turns threat from a by-product of damage into something a card can ask for, and it does so inside the cast every other card already uses — same MP, same hand slot, same cooldown — so the tank's new option costs a card slot and nothing else.

**Problem / Context**
`card_definition` has no effect discriminator for active cards: only `cardType`, which separates actives from passives, and `passiveKind`, which applies to passives alone.
Every active card is therefore "deal damage in a shape", and the reducer that resolves a cast has one branch — the damage pipeline — with the kill rewards behind it.
The threat branch the base of this story sits on added `enemy_threat` and a re-target decision that moves an engaged enemy only when a challenger beats the held target by ten percent, gated by the target's zone and its distance from the enemy.
A taunt has to take the enemy deliberately, and it has to do so without bypassing the eligibility rules that keep an enemy from being handed to somebody who cannot hold it — so whatever writes the target column has to be gated on the same reach the re-target decision already enforces.
Adding a second reducer for the new effect would duplicate the MP charge, the hand-slot derivation, the empty-slot rejection and the cooldown gate, and would rename a reducer four specs and the client bindings already speak.

**Solution Approach**
Add `effectKind` to the card definition with exactly two values, `damage` and `taunt`, declared only on active cards and defaulting to `damage` when content omits it, so the shipped cards need no edit.
The cast reducer branches on it where a cast becomes an effect: `damage` runs the existing pipeline untouched, `taunt` stops before it.
The taunt's figure is a pure function beside the other threat rules — the greatest damage-earned threat on that enemy, or the caster's own standing if that is larger — written into the caster's own row.
Parity rather than a multiplier is what keeps two taunters from feeding each other a higher figure on every cast, and the maximum guarantees the ability can never cost the tank standing.
The cast also stamps a forced target, a character id and an expiry, onto the `enemy` row; `enemyTick` reads it ahead of both the re-target decision and the proximity acquisition, and only uses it while it is unexpired and the character is one the enemy could turn on.
That gate is the eligibility rule the re-target decision is already built from, so the zone and reach rules stay in force for a taunt exactly as for damage.
An idle enemy is acquired onto the forced target instead of the closest character, which is what makes an opening taunt an opening rather than a no-op on an empty ledger.
One card ships with the new effect, at zero power, so content validation can require that a taunt never carries a damage figure.

**Acceptance Criteria**

- An active card may declare `effectKind` as `damage` or `taunt`, an omitted field means `damage`, and a passive card that declares it is rejected.
- A cast from a card declaring `taunt` writes the caster's threat row to the greater of the greatest damage-earned threat on that enemy and the caster's own standing — parity, never above — and leaves the enemy's HP unchanged.
- A taunt never lowers the caster's standing on that enemy, asserted across an empty ledger, the caster holding the greatest threat, another character holding it, and a tie.
- A taunt writes the parity figure and a forced target with an expiry; the enemy attacks the caster while that window is live and eligible, and the ordinary decision takes over when it is not.
- Content validation rejects a taunt card whose `basePower` is not zero, and the shipped taunt card is at zero.
- The integration suite casts the shipped taunt card and reads the ledger row back, and the existing damage-cast tests still show HP falling.

**Out of scope**

- Diminishing returns on repeated taunts.
  It was only ever needed to bound the compounding that parity removed structurally, and it becomes relevant again only if a forced target makes taunt spammable in a way that matters.
- Threat decay, which remains absent for every writer, taunts included.
- A threat HUD or any client display of the ledger.
- Changing what proximity does.
  Acquisition stays proximity's alone for every fight no taunt starts, and the forced target is bounded by the same reach rather than by a rule of its own.
- Passive or triggered taunt effects, and merge-level riders on the new effect.

## Relations

**Realizes**

- [SW-074](../specs/SW-074-the-effectkind-discriminator-decides-what-a-cast-does-and-absent-means-damage.md)
- [SW-075](../specs/SW-075-a-taunt-sets-its-casters-threat-at-parity-with-the-highest-eligible-standing-on-that-enemy.md)
- [CON-048](../specs/CON-048-a-taunt-never-lowers-its-casters-threat.md)
- [CON-049](../specs/CON-049-a-taunt-deals-no-damage-to-the-enemy-it-provokes.md)

**Related**

- [SW-071](../specs/SW-071-damage-dealt-to-an-enemy-accumulates-threat-scaled-by-the-attackers-threat-modifier.md) — the accumulation this writes beside, from the story that deferred taunts
- [SW-062](../specs/SW-062-damage-enemy-identifies-the-card-by-the-callers-own-hand-slot.md) — how the cast finds the card to read
- [SW-072](../specs/SW-072-an-engaged-enemy-switches-target-only-when-a-challenger-beats-the-held-targets-threat-by-ten-percent.md) — the decision that does the taking a taunt sets up
- [CON-046](../specs/CON-046-threat-only-grows-within-an-enemys-life-and-nothing-ever-decays-it.md)
- [SYS-008](../specs/SYS-008-content-is-authored-as-json-validated-then-idempotently-seeded.md)
- [CON-047](../specs/CON-047-acquisition-stays-proximity-based-because-threat-retargets-a-fight-and-never-starts-one.md) — the acquisition this story makes a taunt a second path through
