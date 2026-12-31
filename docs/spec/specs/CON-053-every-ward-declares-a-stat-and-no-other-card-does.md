**Title**
Every ward declares at least one stat modifier, and no other card declares any

**Lens**: CON

**Status**: active

**Description**
Content validation rejects a ward without `stats` or with none above or below zero.
It rejects `stats` on an active card and on a triggered passive.
The fields and their bounds are the ones equipment uses.

**Rationale**
A ward without a stat is a card that does nothing, which is the bug this rule keeps from coming back.
Stats on any other card would be read by nothing.

**Verification Description**
A unit test expects a rejection for a ward without stats, a ward whose stats are all zero, and an active card and a triggered passive with stats.
It expects every shipped ward to pass.

## Relations

**Realizes**

- [SYS-008](SYS-008-content-is-authored-as-json-validated-then-idempotently-seeded.md)

**Related**

- [CON-015](CON-015-a-ward-passive-card-must-have-zero-mp-cost.md) — the other rule on a ward's content

## Changes

- **2026-12-31** — Set active: implementation of STR-026 began.
  The owner approved the spec with its story, so it now generates a traceable to anchor against.
