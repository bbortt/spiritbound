**Title**
A pickup is announced when the server answers, with one request per drop at a time

**Lens**: SW

**Status**: active

**Description**
Pressing the pickup key asks the server for the nearest card or item drop in range that has no request pending.
The key does nothing when every drop in range is already asked for.

The message depends on the answer:

- accepted — the item or card is named as picked up;
- refused — the message says that it was not picked up and gives the server's reason.

After a refusal the drop can be asked for again.
The first-card hint is also spent only on an accepted card pickup.

A bag the client already knows to be full is still reported without asking the server.

**Rationale**
The message used to follow the key press, so a second press before the answer announced the same drop again, and a refusal looked like a success.

Skipping a drop that is already asked for makes quick presses do what the player means: one press, one drop.
Locking the key until the answer arrives was rejected, because it would swallow presses on a slow connection.

**Verification Description**
Unit tests on the choice of drop assert: the nearest one wins; a pending one is skipped for the next nearest; nothing is chosen when all are pending; a refused one can be chosen again.
A browser check presses the key four times quickly over four drops and sees four items and four messages.
It then asks for a drop that no longer exists and sees the refusal instead of a success message.

## Relations

**Realizes**

- [SYS-004](SYS-004-enemy-deaths-roll-level-gated-rarity-weighted-ground-drops.md)

**Related**

- [SW-018](SW-018-ground-drops-despawn-in-60s-and-need-80px-to-pick-up.md) — the server's conditions for a pickup
- [CON-044](CON-044-a-pickup-into-a-full-bag-is-refused-not-dropped.md) — the full-bag refusal, which the client also checks up front
- [SW-060](SW-060-a-tutorial-hint-shows-at-most-once-per-account-on-its-trigger-event.md) — the hint that must not be spent on a failed pickup

## Changes

- **2026-12-27** — Set active: implementation of STR-023 began.
