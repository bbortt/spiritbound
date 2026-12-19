**Title**
The tutorial arc explains each mechanic once per account, as it first occurs

**Lens**: SYS

**Status**: active

**Description**
During the tutorial arc, the first time a player meets one of the
mechanics the arc is responsible for teaching — being aggroed, a card
dropping, acquiring a card, coming within reach of their spirit, gear
dropping, gaining a level, dying — the game explains that mechanic on
screen, once.
The explanation is recorded against the account, not the
character, so it is never repeated on a later life, and an account that
has finished the arc is taught nothing it has already been told.
Death is
the one mechanic still owed to a graduated account, since finishing the
arc happens by dying and a player can reach that point without ever having
died before.

**Rationale**
`GAME_DESIGN.md` makes levels 1-10 the arc that "introduces combat, the
spirit system, card equipping, and the first zone", and the vertical slice
ships all of those mechanics with nothing that introduces them: a new
player is dropped into Hollow Vale with an empty collection, a spirit whose
purpose is unstated, and no indication that gear is destroyed on death or
that cards must be attuned to survive it.

Explaining at the moment of occurrence rather than up front is what keeps
this from being a wall of text nobody reads — and under permadeath,
account scope is the only scope that makes sense, since a per-character
record would re-teach the whole arc every life.

**Verification Description**
Each mechanic's explanation appears on its first occurrence for a fresh
account and does not appear again, on that life or any later one; an
account whose tutorial is already complete sees none of them again, and
sees the permadeath explanation on its next death if graduating was its
first.

## Relations

**Realized by**

- [SW-060](SW-060-a-tutorial-hint-shows-at-most-once-per-account-on-its-trigger-event.md)
- [SW-061](SW-061-mark-milestone-seen-records-an-id-once-per-account.md)
- [CON-038](CON-038-a-milestone-id-outside-the-servers-ceiling-is-rejected.md)

## Changes

- **2026-12-19** — Said what a finished arc still owes.
  "Taught nothing" read as covering death too, but the arc is finished _by_
  dying, so a player who reaches the level cap unharmed would have had the
  permadeath explanation withheld on the first death they ever suffered.
