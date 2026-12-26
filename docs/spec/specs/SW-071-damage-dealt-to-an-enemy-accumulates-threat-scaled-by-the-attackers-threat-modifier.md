**Title**
Damage dealt to an enemy accumulates threat scaled by the attacker's threatModifier

**Lens**: SW

**Status**: active

**Description**
Every time a hit resolves against an enemy, the damage it actually
dealt is multiplied by the attacking character's effective
`threatModifier` and added to that (enemy, character) pair's row in
`enemy_threat`, inserting the row if it does not exist yet.
`threatModifier` is an ordinary `StatBlock` field: base `1.0` from
`computeRaceBase`, stacked additively with every equipped item by
`addStats`, and declared in `equipment.json` as a per-piece delta of
`-0.04` for cloth and `+0.06` for plate, with chain carrying none.
The row is keyed by the enemy and the character, so two characters
hitting the same enemy accumulate side by side and a second enemy of the
same kind keeps its own ledger.

**Rationale**
Damage is the number a damage dealer already produces, so it is the only
aggro input that requires no new player action and no new UI to be
meaningful.
Scaling by a stat rather than by raw damage gives gear a second job
beyond throughput: wearing cloth to stay light also means the mob is
harder to pull off your allies, and wearing plate means you draw it.
A per-pair row rather than a per-enemy total is what makes the number
attributable — a rule cannot say "switch to whoever is highest" over a
sum that has forgotten who contributed what.

**Verification Description**
`content/equipment.test.ts` validates every shipped item through the
schema that declares the field, so a negative cloth delta and a positive
plate delta both parse while a malformed one refuses to load the module.
`client/src/effectiveStats.test.ts` pins the client's `RACE_BASE`
against the server's `computeRaceBase`, so the `1.0` base cannot drift
between the two copies.
The accumulation itself lives in the damage reducer, which no unit test
imports; it is reached by the integration suite that drives a real cast
against a published module.

## Relations

**Realizes**

- [SYS-003](SYS-003-enemies-aggro-chase-and-attack-under-server-authority.md)

**Related**

- [SW-004](SW-004-effective-stats-stack-race-base-with-gear-additively.md) — the additive stacking `threatModifier` rides
- [SW-062](SW-062-damage-enemy-identifies-the-card-by-the-callers-own-hand-slot.md) — the reducer the accumulation sits in
- [CON-046](CON-046-threat-only-grows-within-an-enemys-life-and-nothing-ever-decays-it.md)
