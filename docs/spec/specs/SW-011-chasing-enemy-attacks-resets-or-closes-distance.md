**Title**
A chasing enemy checks target loss, then deaggro range, then attack range, before closing distance

**Lens**: SW

**Status**: active

**Description**
Each tick in the `chasing` state, in this exact order: (1) if the target
character no longer exists or is no longer alive, transition to
`resetting`; (2) else if the distance to the target exceeds DEAGGRO_RANGE
(500px), transition to `resetting` (recording `lastSeenTargetAt`); (3)
else if the distance is within `attackRangePx`, transition to
`cooldown`, which owns the cast timer and the swing; (4) otherwise, step
`CHASE_SPEED * TICK_SECONDS` px toward the target's current position,
snapping exactly onto it rather than overshooting if that step would pass
it.

**Rationale**
A single, ordered branch per tick keeps the state machine simple to reason
about, and gives a fleeing player exactly one lever to end a chase — get
past DEAGGRO_RANGE — with no ambiguity about which condition wins when
several could apply at once.

**Verification Description**
A unit test of the extracted transition logic covers each of the four
branches with fixed enemy/target positions and a dead or missing target,
including boundary values at exactly ATTACK_RANGE and exactly
DEAGGRO_RANGE, and asserts the movement step never exceeds
`CHASE_SPEED * TICK_SECONDS` px and never overshoots the target.

## Relations

**Realizes**

- [SYS-003](SYS-003-enemies-aggro-chase-and-attack-under-server-authority.md)

**Related**

- [CON-003](CON-003-chase-speed-is-always-slower-than-player-move-speed.md)

## Changes

- **2026-12-26** — Arriving in reach transitions to `cooldown` rather than straight to `casting`, and the range is named rather than numbered.
  Entering `casting` here consulted no cooldown timer, so a character who left the telegraph and returned sent the enemy `cooldown → reengage → chasing → casting` with the timer never checked — kiting made it cast faster.
  `cooldown` already owns that timer and now also owns the swing, so a mob that reaches its target starts hitting it either way.
  The ordering this spec pins is unchanged; only the state step 3 moves to.
