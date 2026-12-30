**Title**
A cancelled aim stays cancelled until the key is pressed again

**Lens**: SW

**Status**: active

**Description**
Pressing a card's key starts aiming, and releasing it casts towards the cursor.
While aiming, Escape or either mouse button cancels: the aim indicator disappears, and releasing the key casts nothing, costs no MP and starts no cooldown.
Only a new press starts aiming again.
The key-down events a keyboard repeats while a key is held are not presses.

A left click that cancels still moves the character.
A right click that cancels does not swing the weapon, and the next one does.

The window losing focus cancels every aim as well.
A key released while the page is not focused never delivers a release, so without this an aim held across a tab switch would come back still armed: drawing its indicator with no key down, and spending the next right click on cancelling itself instead of swinging.

**Rationale**
Aiming has to be free to look at, or a player pays MP to learn their own reach.
The left click keeps its movement because stepping out of a red circle must never cost a second click.
The right click loses its swing because an attack made while calling one off is not what the player asked for.

**Verification Description**
The aiming state is a plain module without Phaser, and a unit test drives it with sequences of events.
It asserts that press and release casts once, that press, cancel, repeated key-down events and release casts nothing, and that a new press after a cancel casts again.
It also asserts that a right click is reported as used up only when it cancelled an aim.
Scene wiring, including the cancel on focus loss, is reviewed and tried in the browser, per `005-testing-contract.md` §2.

## Relations

**Realizes**

- [SYS-007](SYS-007-the-hand-is-a-spirit-level-gated-card-loadout.md)

**Related**

- [SW-063](SW-063-one-cast-controller-per-active-hand-slot-built-from-the-equipped-rows.md) — the controller that owns the aim
- [CON-040](CON-040-a-cast-the-caller-cannot-pay-for-is-rejected-whole-and-its-mp-is-deducted-with-its-damage.md) — MP is only charged by a cast that is sent

## Changes

- **2026-12-30** — Added the cancel on focus loss.
  The aim module was already
  proof against a repeated key-down, but nothing covered a key released while
  the page was unfocused, and the browser delivers no release for it.
  Behaviour change in the scene wiring only; the module is unchanged.

- **2026-12-30** — Set active: implementation of STR-025 began.
  The spec is authored, reviewed and approved, so it now generates a traceable for the code written in this increment to anchor against.
