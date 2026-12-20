**Title**
A cast naming a hand slot the caller has nothing equipped in is rejected, never silently ignored

**Lens**: CON

**Status**: planned

**Description**
`damageEnemy` called with an active slot index the caller has no
`equipped_card` row for throws a `SenderError`.
It does not fall back to
the bare weapon swing, does not substitute another slot, and does not
return quietly having applied nothing.
A slot index outside the range
`-1 .. activeCap - 1` is rejected the same way.

**Rationale**
The reducer's existing misses split two ways: a dead or absent enemy
returns quietly, a cross-zone enemy throws.
An empty slot belongs with
the second group.
Returning quietly would make the one case that
indicates a desynchronised or modified client — a cast from a slot that
holds nothing — indistinguishable from the ordinary races the quiet
returns exist to absorb, and would hide the exact failure that
[SW-TMP-002](SW-TMP-002-one-cast-controller-per-active-hand-slot-built-from-the-equipped-rows.md)'s
rebuild-on-change is there to prevent.

Falling back to the bare swing is rejected for the same reason: it would
turn a bug into damage, so a client whose hand view has drifted would
keep landing hits and nothing would ever surface the drift.

**Verification Description**
An integration test calls `damageEnemy` for an active slot with nothing
equipped and asserts the call is rejected and the enemy's HP is
unchanged; a second asserts the same for a slot index above the
character's active cap.

## Relations

**Realizes**

- [SYS-007](SYS-007-the-hand-is-a-spirit-level-gated-card-loadout.md)

**Related**

- [SW-TMP-001](SW-TMP-001-damage-enemy-identifies-the-card-by-the-callers-own-hand-slot.md)
- [SW-TMP-002](SW-TMP-002-one-cast-controller-per-active-hand-slot-built-from-the-equipped-rows.md)
