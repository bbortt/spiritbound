**Title**
A held spell can be called off

**Status**: done

**Business Value**
Holding a card's key shows the area it would hit, which is how a player learns their reach.
That is only useful if looking does not commit them: today, checking the distance costs the MP and the cooldown.

**Problem / Context**
A left click and Escape are meant to cancel a held spell.
The keyboard repeats the key-down event while a key is held, and each repeat starts aiming again, so the spell is cast on release anyway.
A right click swings the weapon and leaves the spell armed.
This is GitHub issue #191.

**Solution Approach**
Ignore repeated key-down events, so only a real press starts aiming.
Let the right mouse button cancel as well, in place of the swing it would otherwise make.

**Acceptance Criteria**

- Holding a key, clicking either mouse button and then releasing the key casts nothing, however long the key was held.
- The same holds for Escape.
- A cancelled spell costs no MP and starts no cooldown.
- Holding and releasing a key without cancelling still casts towards the cursor.

**Out of scope**

- An option to cast on key press without aiming first.
- Cast-time cards and interrupting them, which is GitHub issue #118.

## Relations

**Realizes**

- [SW-090](../specs/SW-090-a-cancelled-aim-stays-cancelled-until-the-key-is-pressed-again.md)

**Related**

- [SW-063](../specs/SW-063-one-cast-controller-per-active-hand-slot-built-from-the-equipped-rows.md) — the cast controllers this changes
