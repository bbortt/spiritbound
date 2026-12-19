**Title**
A milestone id outside the server's ceiling is rejected, not stored

**Lens**: CON

**Status**: active

**Description**
`markMilestoneSeen` rejects any `milestoneId` below 1 or above
`MILESTONE_ID_MAX` (64) with a `SenderError`, so
`accountProgress.unlockedMilestoneIds` can never hold more than
`MILESTONE_ID_MAX` entries however the reducer is called.

**Rationale**
This is a public reducer taking an unconstrained `u32` and appending to a
growing array, which is an unbounded write on a row that is read on every
connect.
A ceiling bounds it without the server having to know the hint
content — the thing that would otherwise force a redeploy to add a hint.

Rejecting rather than silently ignoring is the deliberate half.
A dropped
id leaves the client believing the hint was recorded while the server never
stored it, so that hint re-shows on every subsequent trigger, forever — the
loudest possible failure presented as the quietest.
An error instead
surfaces a client that has outrun the server's ceiling at the moment it
first happens.

**Verification Description**
A source-text test asserts the range check precedes the append and uses the
declared ceiling; the integration suite asserts ids of 0 and
`MILESTONE_ID_MAX + 1` are rejected and leave the array untouched, and that
the boundary values 1 and `MILESTONE_ID_MAX` are accepted.

## Relations

**Realizes**

- [SYS-017](SYS-017-the-tutorial-arc-explains-each-mechanic-once-per-account-as-it-first-occurs.md)

**Related**

- [SW-061](SW-061-mark-milestone-seen-records-an-id-once-per-account.md) — the reducer this bounds
- [CON-016](CON-016-an-invalid-config-refuses-to-start-the-module.md) — the same refuse-rather-than-degrade stance for operator input
