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
A taunt has to win that comparison deliberately, and it has to do it without writing the target column directly, or it would bypass the eligibility rules that keep an enemy from being handed to somebody who cannot hold it.
Adding a second reducer for the new effect would duplicate the MP charge, the hand-slot derivation, the empty-slot rejection and the cooldown gate, and would rename a reducer four specs and the client bindings already speak.

**Solution Approach**
Add `effectKind` to the card definition with exactly two values, `damage` and `taunt`, declared only on active cards and defaulting to `damage` when content omits it, so the shipped cards need no edit.
The cast reducer branches on it where a cast becomes an effect: `damage` runs the existing pipeline untouched, `taunt` stops before it.
The taunt's figure is a pure function beside the other threat rules — the greatest threat on that enemy times `1.2`, or the caster's own standing if that is larger — written into the caster's own row and nowhere else.
The multiplier clears the re-target band decisively, and the maximum guarantees the ability can never cost the tank standing.
No target column is written: the existing re-target decision takes the taunter on the next tick, which keeps the zone and reach rules in force for a taunt exactly as for damage.
One card ships with the new effect, at zero power, so content validation can require that a taunt never carries a damage figure.

**Acceptance Criteria**

- An active card may declare `effectKind` as `damage` or `taunt`, an omitted field means `damage`, and a passive card that declares it is rejected.
- A cast from a card declaring `taunt` writes the caster's threat row to the greater of the greatest threat on that enemy times `1.2` and the caster's own standing, and leaves the enemy's HP unchanged.
- A taunt never lowers the caster's standing on that enemy, asserted across an empty ledger, the caster holding the greatest threat, another character holding it, and a tie.
- A taunt writes threat only: the enemy's target column is untouched, and the existing re-target decision is what moves the enemy afterwards.
- Content validation rejects a taunt card whose `basePower` is not zero, and the shipped taunt card is at zero.
- The integration suite casts the shipped taunt card and reads the ledger row back, and the existing damage-cast tests still show HP falling.

**Out of scope**

- Forcing an enemy's target on a taunt.
  The re-target decision and its eligibility rules stay the only way an enemy changes who it is fighting.
- Threat decay, which remains absent for every writer, taunts included.
- A threat HUD or any client display of the ledger.
- Taunting an enemy that has not acquired a target: acquisition stays proximity-based.
- Passive or triggered taunt effects, and merge-level riders on the new effect.

## Relations

**Realizes**

- [SW-074](../specs/SW-074-the-effectkind-discriminator-decides-what-a-cast-does-and-absent-means-damage.md)
- [SW-075](../specs/SW-075-a-taunt-sets-the-casters-threat-twenty-percent-above-the-highest-threat-never-below-its-own-standing.md)
- [CON-048](../specs/CON-048-a-taunt-never-lowers-its-casters-threat.md)
- [CON-049](../specs/CON-049-a-taunt-deals-no-damage-to-the-enemy-it-provokes.md)

**Related**

- [SW-071](../specs/SW-071-damage-dealt-to-an-enemy-accumulates-threat-scaled-by-the-attackers-threat-modifier.md) — the accumulation this writes beside, from the story that deferred taunts
- [SW-062](../specs/SW-062-damage-enemy-identifies-the-card-by-the-callers-own-hand-slot.md) — how the cast finds the card to read
- [SW-072](../specs/SW-072-an-engaged-enemy-switches-target-only-when-a-challenger-beats-the-held-targets-threat-by-ten-percent.md) — the decision that does the taking a taunt sets up
- [CON-046](../specs/CON-046-threat-only-grows-within-an-enemys-life-and-nothing-ever-decays-it.md)
- [SYS-008](../specs/SYS-008-content-is-authored-as-json-validated-then-idempotently-seeded.md)
