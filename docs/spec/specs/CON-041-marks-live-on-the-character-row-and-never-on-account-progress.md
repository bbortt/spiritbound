**Title**
Marks live on the character row and never on account-level progress

**Lens**: CON

**Status**: active

**Description**
The only currency column in the schema is `character.marks`, an unsigned
integer on the character row, which every life creates afresh at zero.
`account_progress` carries no currency column and no other power-bearing
scalar — account-level progress remains access and cosmetics, never power.
No reducer copies marks from a dying character onto an account row or onto
the next character.

**Rationale**
Pillar one makes money part of the body: physical things die with the body,
and a currency that survived death would be the one physical thing that did
not.
Pillar two depends on the same wall — money that persists across lives is
money a player has no reason to spend before venturing out, which collapses
the preparation loop the game is built on.
The account-progress rule is the third wall: `account_progress` exists for
cross-death access and cosmetics, so putting a balance there would make a
character-creation choice into an account-wide bank and reintroduce, through
the back door, the no-banks-and-no-stashes economy `GAME_DESIGN.md` holds
open for later.

**Verification Description**
An integration test in `spacetimedb/integration/death.integration.test.ts`
reads `account_progress` for a `marks` column and expects that read to
fail, so adding the column later breaks a test rather than passing review.
The same test asserts the currency it did earn is zero on the dead character
row and zero again on the next life's row, which is what makes the column
per-life rather than account-level in practice.
The two table definitions are anchored to this spec, so coverage shows the
constraint is attached to the schema it governs.

## Relations

**Related**

- [SW-066](SW-066-death-destroys-the-marks-a-character-carried-and-the-next-life-starts-at-zero.md) — the per-life behaviour this constraint makes possible
- [STR-006](../stories/STR-006-death-and-retention.md) — the retention story whose boundary this draws
