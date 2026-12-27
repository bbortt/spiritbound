**Title**
An idle enemy aggroes onto the closest alive character within AGGRO_RANGE in its zone

**Lens**: SW

**Status**: active

**Description**
Each tick, an idle enemy scans every alive character in its own zone and,
if at least one is within AGGRO_RANGE (300px), aggroes onto the single
closest one — transitioning `idle` → `chasing` and recording that
character's id as `targetCharacterId`.
If none are in range, it stays
idle.
A character exactly at the AGGRO_RANGE boundary counts as in range;
one beyond it does not.
There is one exception: while a taunt's forced target is still inside its
window, that character is acquired instead of the closest one, whether or
not it is the closest.
The exception is bounded by `deaggroRangePx` rather than `aggroRangePx`,
so an idle enemy is still never handed to somebody it could not then
chase without deaggroging, and it applies only while the window is live.
With no forced target the rule above is unchanged, and proximity owns
every acquisition a taunt does not make.

**Rationale**
Closest-in-range (rather than first-found in iteration order, or a random
pick among candidates in range) makes aggro feel spatially fair and
predictable to a player watching an enemy from a distance.

**Verification Description**
A unit test of the extracted transition logic supplies multiple candidate
characters at various distances (some within range, some beyond, one
exactly at the boundary) and asserts the nearest in-range character is
targeted, and that no aggro occurs when every candidate is beyond
AGGRO_RANGE.

## Relations

**Realizes**

- [SYS-003](SYS-003-enemies-aggro-chase-and-attack-under-server-authority.md)

## Changes

- **2026-12-27** — The description gains the one exception closest-in-range
  now has: a taunt's live forced target is acquired ahead of it.
  Without the exception an opening taunt would be a no-op on an enemy
  nobody is close enough to aggro, which is exactly the case the taunt
  exists for.
  The exception is gated on the same reach the re-target decision uses, so
  it cannot hand an enemy to a character the very next tick would deaggro
  from; everything else about the rule, and the whole of its rationale, is
  unchanged.
