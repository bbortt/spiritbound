**Title**
The HUD and the character sheet show the active character's own marks

**Lens**: SW

**Status**: active

**Description**
`GameScene`'s HUD renders a marks line from the local character row, and
`CharacterSheet`'s header renders the same number, both refreshed by the
character-row update that already drives the level and HP/MP readouts.
The number shown is the active character's `marks` and nothing else: no
other player's balance, no account total, no sum over past lives.
When the character dies the line reads zero with everything else on the dead
row, and the next life opens at zero again.

A gain also floats off the character at the moment it is credited, in the same
gold as the XP a kill pays over the corpse.
The amount floated is the rise in the row's own `marks`, so it is the number the
server credited rather than a client-side re-derivation of the kill rule, and
any later source of marks floats without being taught about it.
Only a gain floats: death zeroes the same column on the same row, and that loss
is the death overlay's to report.

**Rationale**
Currency a player cannot see is not a currency: preparation over reaction
only has tension if the pile you are risking is legible at a glance, next to
the HP and level it is being gambled against.
Putting it on the two surfaces that already show per-character state avoids a
third readout to learn, and keeps one source of truth — the character row —
feeding every number the player sees.

**Verification Description**
Per `.claude/.ai-project-context/005-testing-contract.md`, Phaser and DOM
rendering code has no harness in this repository and is verified by manual
browser QA rather than by a `verifies` unit test.
The implementation is anchored to this spec so coverage records it; the
observable check is that the HUD marks line and the character sheet header
both show the same number, that the number rises after a kill, and that it
reads zero after death and at the start of the next life.
The float is checked in the same pass: a kill shows `+N Marks` rising off the
character, the `N` matches the rise in the HUD line, and dying shows no float
for the balance it wipes.

## Relations

**Related**

- [SW-066](SW-066-death-destroys-the-marks-a-character-carried-and-the-next-life-starts-at-zero.md) — the number this renders, and why it goes back to zero
- [SW-065](SW-065-a-kill-that-pays-xp-also-pays-marks.md) — where the number comes from

## Changes

- **2026-12-25** — A marks gain now floats off the character as it is credited, beside the HUD line that was this spec's only readout.
  The number floated is the rise in the row's own column, so nothing re-derives the kill rule client-side.
  The HUD and character-sheet rendering this spec pins is unchanged.
