**Title**
A hit is shown when the effect reaches the enemy, within 200 milliseconds

**Lens**: SW

**Status**: active

**Description**
The effect of a player's attack runs outwards from the caster and reaches the full range after 200 milliseconds.
An enemy the attack struck shows the result when the effect gets to it: after 200 milliseconds times its distance divided by the range, and never later than 200 milliseconds.
The result is the damage number, the drop of its HP bar and, on a kill, its death and the XP text.
If the server's answer arrives after that moment, the result is shown as soon as it arrives.
The flash a card's cast leaves on the enemy, and the camera shake of a hit, come at that moment without waiting for the server, because they show that the attack connected and not what it did.
The ball of the bare weapon swing moves at the same pace, so a swing follows the same rule.

Only the display waits.
The client still sends the hit at the moment of the cast, and the server still resolves it at once.
Damage the player takes, enemy warnings and enemy movement are never held back.
HP changes from another source that arrive for a struck enemy during the wait are shown together with the hit.
They wait for the effects that were already travelling when they arrived, not for the first effect to land: a second, nearer cast reaches the enemy sooner, and showing the answer then would put the number on screen ahead of the blow it belongs to.
The wait is still never longer than 200 milliseconds from the moment the answer arrived, so a cast fired after it cannot hold it back.
An enemy that respawns during the wait drops what was pending.

**Rationale**
A number that appears before the blow lands makes the two look unrelated.
Resolving damage later on the server would fix the look and break the game: an enemy could move or die between the cast and the hit, and the player's aim would no longer decide.
The limit of 200 milliseconds keeps the HP bar honest, because a player who sees a living enemy for longer spends their next cast on a corpse.
Danger to the player is never delayed, since under permadeath a late warning can cost a character.

**Verification Description**
A unit test over the timing asserts zero at the caster, 200 milliseconds at full range, a value in between at half range, and the 200 millisecond limit for an enemy whose centre lies past the range.
It also asserts that an answer arriving late is shown at once, and that a respawn drops the pending result.
Further cases assert that a nearer second cast landing first does not show the first cast's answer, and that an answer is never held longer than one reach from its arrival however late the next effect lands.
The marks test of [CON-051](CON-051-a-cast-effect-shows-exactly-the-area-the-cast-hits.md) asserts that every theme reaches the edge by 200 milliseconds.
Whether it feels right is judged on the preview page and in the game.

## Relations

**Related**

- [ARCH-003](ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md) — unchanged: the client confirms at the cast, the server resolves
- [SW-008](SW-008-bare-weapon-swing-substitutes-weapon-stats-for-a-card.md) — the swing that follows the same timing
- [SW-087](SW-087-a-cast-looks-like-its-cards-theme-not-its-shape.md)

## Changes

- **2026-12-30** — Said which effect a held answer waits for, and bounded the
  wait from the answer's arrival.
  The implementation flushed everything queued
  the moment any impact landed, so two casts of different reach on one enemy
  showed the first cast's damage number up to about 100 ms before its effect
  arrived — the failure this spec's own rationale names.
  Behaviour change,
  with the two cases above added.

- **2026-12-30** — Separated the hit flash and the camera shake from the server's result.
  A taunt changes no HP, so a flash that waited for a result would never appear.
- **2026-12-30** — Set active: implementation of STR-024 began.
  The spec is authored, reviewed and approved, so it now generates a traceable for the code written in this increment to anchor against.
