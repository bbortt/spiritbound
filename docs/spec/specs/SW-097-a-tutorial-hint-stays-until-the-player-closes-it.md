**Title**
A tutorial hint stays on screen until the player closes it, and only then counts as seen

**Lens**: SW

**Status**: active

**Description**
A tutorial hint is a framed note in the top-right corner of the game view, below the level, spirit and marks lines.
It has a title, a text and one button, and only a click on that button closes it.
It fades in over half a second, or appears at once for a player whose system asks for reduced motion.
It has no timer, and neither an event in the game nor the character's death removes it.

Several open hints are stacked, the oldest on top, and each closes on its own.
A hint does not pause the game, and a click on it does not move the character.
Panels such as the bag and the collection open over it.

The hint is recorded for the account when it is closed, not when it appears.
A hint that was never closed is therefore shown again the next time its event happens after a reload.
While it is open, the same event does not open it twice.

Short messages that confirm an action, such as a pickup, are not hints and still fade by themselves.

**Rationale**
Hints appear during fights and over loot, which is when a player has no time to read.
A timer long enough for everyone would be too long for most, so the reader decides.
Recording on close follows from that: a hint that nobody confirmed has not been read.
A pausing dialog was rejected, because the world is shared and does not stop for one player.

**Verification Description**
A unit test asserts that every hint has a title, a text and a button label.
The running game is checked for a hint that is still open after 30 seconds, closes on its button, stays closed after a reload, and comes back after a reload when it was not closed.

## Relations

**Realizes**

- [SYS-017](SYS-017-the-tutorial-arc-explains-each-mechanic-once-per-account-as-it-first-occurs.md)

**Related**

- [SW-060](SW-060-a-tutorial-hint-shows-at-most-once-per-account-on-its-trigger-event.md) — which hint an event shows; loses its hold duration
- [SW-061](SW-061-mark-milestone-seen-records-an-id-once-per-account.md) — the record written on close

## Changes

- **2027-01-01** — Set active: implementation of GitHub issue #217 began.
  The owner approved the spec, the texts and the look on a mockup.
