**Title**
markMilestoneSeen records a milestone id once per account

**Lens**: SW

**Status**: active

**Description**
`markMilestoneSeen({ milestoneId })` appends `milestoneId` to the sender
account's `accountProgress.unlockedMilestoneIds` unless it is already
there, in which case the reducer returns without writing.
An uninitialised
account is rejected with the same error `markPrologueSeen` raises.
The
server does not know what any id means: the hint content is the client's
(`client/src/tutorialHints.ts`), so adding a hint needs no redeploy.

**Rationale**
Idempotence is load-bearing rather than defensive.
The client calls this when the player closes a hint
([SW-097](SW-097-a-tutorial-hint-stays-until-the-player-closes-it.md)), and the
same account can have that hint open in two windows, so the same id can arrive
twice.

Keeping the id vocabulary client-side follows the same split as
`zone.masteredMessage` and the content JSON: the server owns whether a
thing is recorded, the content owns what it says.

**Verification Description**
A source-text test asserts the reducer dedupes before appending and reads
the sender's own row; the integration suite covers that a shown hint
survives a reconnect, that a repeated call leaves the array length
unchanged, and that an uninitialised account is rejected.

## Relations

**Realizes**

- [SYS-017](SYS-017-the-tutorial-arc-explains-each-mechanic-once-per-account-as-it-first-occurs.md)

**Related**

- [SW-060](SW-060-a-tutorial-hint-shows-at-most-once-per-account-on-its-trigger-event.md) — the selection this records the outcome of
- [CON-038](CON-038-a-milestone-id-outside-the-servers-ceiling-is-rejected.md) — the bound on what this will store
- [CON-036](CON-036-the-prologue-flag-is-account-scoped-server-held-and-flips-at-most-once.md) — the same account-scoped, server-held shape for the prologue

## Changes

- **2027-01-01** — The client now calls this when a hint is closed, not when it is drawn.
  The reducer is unchanged.
