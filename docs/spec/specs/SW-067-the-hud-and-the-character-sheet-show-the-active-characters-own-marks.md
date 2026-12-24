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

## Relations

**Related**

- [SW-066](SW-066-death-destroys-the-marks-a-character-carried-and-the-next-life-starts-at-zero.md) — the number this renders, and why it goes back to zero
- [SW-065](SW-065-a-kill-that-pays-xp-also-pays-marks.md) — where the number comes from
