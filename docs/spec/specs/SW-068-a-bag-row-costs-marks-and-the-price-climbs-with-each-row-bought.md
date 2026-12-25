**Title**
A bag row costs marks and the price climbs with each row bought

**Lens**: SW

**Status**: active

**Description**
A character's bag opens each life at `inventory.startRows` rows and can be
widened a row at a time up to `inventory.maxRows`, paid for in marks.

The price of the next row is `inventory.rowCostMarks` multiplied by the number
of rows already bought plus one, so the first widening costs the base and each
one after it costs that much more again.
Rows bought is derived from the character's current slot count, not stored
beside it.

`expandBag` is the only way the count moves.
It refuses a character who cannot pay and a bag already at the maximum, and
when it succeeds it deducts the marks and adds `inventory.slotsPerRow` slots in
the same write.
`decideExpand` makes that decision.
The inventory panel asks the same question before the call, so that it can
price its button and grey it out rather than let the player discover the price
from an error — it does so through a hand-synced duplicate in
`client/src/bagRows.ts`, the pattern this boundary already uses for the XP
curve (`ARCH-011`), the level curve and the hand slots.
A unit test asserts the two copies still agree, so a disabled button and a
refused call cannot come to disagree about why.

The bag is character-owned, like the marks that widen it: it opens at
`startRows` again with every life, and the rows a dead character bought die
with them.

**Rationale**
Marks had no sink.
A currency that only accumulates is a score, and the whole point of a per-life
currency is that it is spent inside the life that earned it or lost with it
(`SW-066`) — which only becomes a decision when there is something to spend it
on and not quite enough for all of it.

The price climbing is what makes it a decision rather than a checklist.
At a flat price the answer is always "buy every row as soon as you can afford
the first", because nothing later competes; at a climbing price the last row
costs a meaningful share of a life's earnings and has to beat whatever else
marks come to buy.

Rows rather than single slots because the bag is rendered as a grid: a row is
the unit the player sees appear, and a purchase that visibly changes the shape
of the panel reads as progress in a way one more cell does not.

**Verification Description**
Unit tests over the pure rules: `nextRowCost` returns the base at the starting
size and climbs by the base per row bought, `decideExpand` returns `atMax` at
the ceiling, `tooPoor` with the cost attached when the marks fall short by one,
and `expand` with the deducted cost and the widened slot count otherwise.

An integration test drives `expandBag` against a live module: a character with
exactly the cost pays it and gains a row, their marks land at zero, a second
call with nothing left is refused, and the slot count is unchanged by the
refusal.

A further unit test sweeps the client duplicate against the server's across
every slot count the bag can reach and every price boundary around it, so the
panel cannot start pricing a row differently from the reducer that sells it.

## Relations

**Realizes**

- [SYS-001](SYS-001-equip-gear-to-change-combat-stats.md)

**Related**

- [SW-065](SW-065-a-kill-that-pays-xp-also-pays-marks.md) — where the marks come from
- [SW-066](SW-066-death-destroys-the-marks-a-character-carried-and-the-next-life-starts-at-zero.md) — why the rows die with the character
- [CON-041](CON-041-marks-live-on-the-character-row-and-never-on-account-progress.md) — the column this spends
- [CON-044](CON-044-a-pickup-into-a-full-bag-is-refused-not-dropped.md) — what the capacity it buys actually stops
