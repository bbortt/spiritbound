**Title**
Death destroys the marks a character carried and the next life starts at zero

**Lens**: SW

**Status**: active

**Description**
`_handleDeath` sets `character.marks` to zero on the dying character's row,
in the same update that stamps `alive: false` and `diedAt`.
`startLife` inserts the new character's row with `marks` zero, so a life
that follows a death begins with no money whatever the corpse was carrying.
Nothing copies marks between character rows, and no account-level row holds
a copy of them.

**Rationale**
Money belongs to the body, and pillar one says physical equipment never
survives death — currency is the most physical thing a character carries.
Pillar two turns that loss into a mechanic rather than a punishment: the
money you still hold when you die is money you chose not to spend preparing,
and the only way to keep it through a life is to push it out the door before
you venture out.
Zeroing the corpse as well as starting the next life at zero keeps the dead
row honest about what was lost, instead of leaving it holding money no living
character can reach.

**Verification Description**
An integration test in `spacetimedb/integration/death.integration.test.ts`
earns marks on a character, kills it over HTTP, and asserts the dead row's
`marks` is zero; it then calls `start_life` again on the same identity and
asserts the new alive row's `marks` is zero as well.
That is the whole rule exercised end-to-end: earned, destroyed, and absent
from the life that follows.

## Relations

**Related**

- [SYS-006](SYS-006-death-destroys-gear-and-un-attuned-cards-keeps-only-what-was-attuned.md) — the death handler this rule lives beside
- [SW-026](SW-026-death-always-destroys-gear-and-a-spiritless-account-loses-every-card.md) — gear destruction as the precedent for what death takes
- [SW-056](SW-056-every-life-starts-with-the-starter-weapon-equipped.md) — the same insert's other per-life starting state
- [CON-041](CON-041-marks-live-on-the-character-row-and-never-on-account-progress.md) — where the currency is allowed to live
