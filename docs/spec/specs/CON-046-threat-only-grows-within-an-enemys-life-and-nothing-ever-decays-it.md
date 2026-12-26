**Title**
Threat only grows within an enemy's life and nothing ever decays it

**Lens**: CON

**Status**: active

**Description**
An `enemy_threat` row's `threat` value may only be written upward: the
single additive write is `damage × threatModifier` on a resolved hit.
No timer, no distance check, no out-of-combat window and no elapsed
tick may subtract from it.
The only other permitted write to the row set is the wholesale delete
when the enemy dies or resets.
A row therefore records what a fight has produced so far, exactly, and
never a discounted approximation of it.

**Rationale**
The re-target rule compares a challenger against the held target's
current threat, so any silent decay would make the comparison depend on
when the last hit landed rather than on who has actually been fighting.
A ledger that bleeds is a ledger whose value is a function of the clock,
which would reintroduce the timing accident threat exists to replace.
Bounding growth by deletion at death and reset already keeps the table
small, so decay would buy nothing but ambiguity.

**Verification Description**
The only additive site is in the damage reducer, and the only other
write is the delete covered by `SW-073`; neither is reachable from the
unit suite, so this invariant is held by construction and reviewed
against the reducer's write sites whenever `enemy_threat` gains a
writer.

## Relations

**Related**

- [SW-071](SW-071-damage-dealt-to-an-enemy-accumulates-threat-scaled-by-the-attackers-threat-modifier.md) — the one additive write this bounds
- [SW-073](SW-073-an-enemys-threat-rows-are-cleared-when-it-dies-and-when-it-resets.md) — the delete that keeps the bound finite
