**Title**
`apply_damage` only damages the caller's own character

**Lens**: SW

**Status**: active

**Description**
`applyDamage` takes a character id from its caller.
It damages that character only when it is the caller's own living character, and refuses every other target.
A refused call changes nothing: no damage, no death, no row written.

The reducer stays a world-damage source with no attacker behind it, so the damage is still mitigated by the target's own effective stats and carries no level scaling or attacker stats.

**Rationale**
Death destroys a character's gear and every card it did not attune, and a character id is never reused, so a lethal call is final.
The `character` table is public, because the client draws other players from it, so every character id is readable by everyone.
Without this rule any connected identity could end any other player's run from anywhere on the map, which is permadeath turned against the player it is meant to bind ([SYS-006](SYS-006-death-destroys-gear-and-un-attuned-cards-keeps-only-what-was-attuned.md)).

Self-damage stays allowed, because the integration suite needs a deterministic way to hurt and to kill the character it owns, and because a player can already walk into an enemy.
This is the caller's own account acting on the caller's own character, which no pillar forbids.

**Verification Description**
An integration test has a second identity call the reducer against the first identity's character and expects the call to be rejected, the character to still be alive, and its HP to be unchanged.
The suites that hurt or kill their own character through this reducer keep passing unchanged.

## Relations

**Realizes**

- [SYS-006](SYS-006-death-destroys-gear-and-un-attuned-cards-keeps-only-what-was-attuned.md)

**Related**

- [ARCH-003](ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md) — the server resolves damage, and this says whose damage it will resolve
- [ARCH-007](ARCH-007-hand-changes-only-at-a-spirit-is-enforced-client-side-only.md) — the other recorded hole in the same trust boundary

## Changes

- **2026-12-31** — Set active: the fix for GitHub issue #207 began.
  The reducer had no caller check and no spec; this records the rule the fix enforces.
