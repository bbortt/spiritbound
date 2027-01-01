**Title**
The prologue's verse is readable on every plate

**Lens**: SW

**Status**: active

**Description**
`PrologueScene` draws the verse over a dark ink wash at the bottom of the screen.
The wash fades in from nothing above the verse and is at full strength behind all of its lines.
It is shown only while a beat has both a plate and lines, and it stays still when one verse follows another.
The subject of a plate sits above the wash.

Every voice colour reaches a contrast ratio of at least 4.5 to 1 against the wash, even if the plate behind it is pure white.

**Rationale**
The plates are ink and watercolour, and many of them are light paper.
The verse colours are pale, because the prologue begins and ends in the dark, so without a wash the verse disappears on half of the plates.
Dark text on light plates was rejected: the colours tell the three voices apart, and a second set would have to be chosen per plate.
4.5 to 1 is the WCAG AA minimum for text of this size.

**Verification Description**
A unit test computes the contrast of each voice colour against the wash over white.
The running prologue is checked by eye on light and dark plates.

## Relations

**Related**

- [STR-015](../stories/STR-015-the-prologue-plays-once-per-account-before-the-first-life.md) — the prologue this belongs to
- [SW-076](SW-076-the-prologue-teaches-the-controls-before-a-characters-first-life.md) — the last beat, which is drawn the same way

## Changes

- **2027-01-01** — Set active: implementation of GitHub issue #219 began.
  The owner approved the redrawn plates and the wash.
