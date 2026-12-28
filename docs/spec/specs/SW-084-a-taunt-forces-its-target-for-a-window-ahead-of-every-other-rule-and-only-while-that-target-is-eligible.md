**Title**
A taunt forces its target for a window, ahead of every other rule, and only while that target is eligible

**Lens**: SW

**Status**: active

**Description**
A cast whose card declares `taunt` stamps two columns onto the `enemy` row: the character id the enemy is to attack, and the instant that claim expires.
`TAUNT_FORCED_TARGET_SECONDS` sets the length of the window.
It is shorter than the shipped taunt card's own cooldown — 3 s against `stand-firm`'s 6 s — so the enemy is left free for at least as long as it was held.
That bound holds against any client, not only a cooperating one, because [SW-085](SW-085-a-card-cooldown-is-enforced-by-the-server-against-its-own-clock.md) enforces the cooldown in the cast reducer against the server's own clock.
MP bounds it as well — `stand-firm` costs 15 MP against a 0.3/s base regen — but the cooldown is what makes the window's own arithmetic true.
`enemyTick` reads the window ahead of every other decision it makes, in this order:

- past its expiry — or with no expiry recorded at all — the window is cleared and the ordinary rules apply;
- still live, and the named character is one the enemy could turn on — alive, in the enemy's own zone, inside `deaggroRangePx` — that character _is_ the target: in the `idle` branch it is acquired instead of the closest character, and in the `chasing`, `casting` and `cooldown` branches it replaces whatever the threat band would have chosen;
- still live but not eligible right now, the window is kept and the ordinary decision runs untouched, so a frame of ineligibility does not spend what the cast paid for.

Eligibility is `isWithinThreatReach`, the predicate `eligibleThreatChallengers` is already built from, so the gate is not a second opinion about reach: a forced target and a challenger are offered under exactly the same rule.
A window is cleared once, by the tick that finds it expired, ahead of every state branch — including `resetting`, whose branch never consults the target — so it cannot outlive the tick that discovered it gone.
A respawn clears it too, because `enemyTick` skips dead enemies and so cannot sweep a window that outlived the death which ended the fight; the respawn interval being longer than the window is configuration, not a guarantee.
The forced target is written by the taunt after the acquisition that same cast may have run, so an opening taunt cannot be undone by the very initialisation it performed.

**Rationale**
While a taunt wrote threat only, taking an enemy required strictly exceeding whoever held it.
Two tanks alternately taking it then required each to exceed the other, which is exactly the compounding an earlier clamp failed to stop and a later rewrite removed at the root: bounding the compounding and preserving the swap are mutually exclusive in that design.
A forced target takes the enemy instead of out-bidding for it, so neither property has to be given up — two taunters trading casts both sit level, and the forced target is what moves the enemy between them.

It is also what makes an opening taunt an opening.
With threat as the only mechanism, every term in the figure is zero on an empty ledger, so the cast spent MP and the enemy kept whoever proximity handed it.
An idle enemy now acquires onto the taunter directly, which is why acquisition is no longer proximity's alone and why `CON-047` and `SW-010` were amended with it.

Gating the window on `eligibleThreatChallengers`' predicate is the whole of what separates this from the blind write the original rationale turned down.
A blind write would hand over an enemy the taunter may not be eligible to hold — outside the enemy's zone, or beyond `deaggroRangePx` — and the next tick would undo it, or deaggro an enemy that had just been handed over.
Read through the gate, that objection has nothing to bite on: an enemy is only ever handed to somebody it could turn on, and an ineligible read falls through to the ordinary decision with the window intact rather than burning it.

Keeping the window rather than clearing it on a transient ineligibility is deliberate.
Ineligibility is often a frame rather than a refusal — a character stepping out of reach, a spawn not yet visible — and spending the window on the first one would make a taunt worth whatever the caster happened to be doing at the instant it landed.

The window is bounded by `deaggroRangePx` rather than by `aggroRangePx` because that is the range the state machine deaggros on.
The two acquisition paths therefore do not agree on reach, and are not meant to: a taunt pulls from further out than walking up does.
What they agree on is the property that matters — a target acquired at `aggroRangePx` and one forced at `deaggroRangePx` are both ones the enemy can chase without the next tick undoing the acquisition.

**Verification Description**
`spacetimedb/src/rules/enemyAi.test.ts` unit-tests the gate as a pure function: no window, a window that has expired at and before now, a window with no expiry recorded, a live window over an eligible character, and each way a live character can be momentarily unusable — beyond reach, in another zone, dead, and not read at all — which must all return "keep" rather than "clear".
It also asserts the gate agrees with `eligibleThreatChallengers` character by character over a fixed set of positions, including one exactly at `deaggroRangePx` and one past it, which is what stops the gate becoming a second opinion about reach.

`spacetimedb/src/tauntWriteOrder.test.ts` pins the order the taunt writes in — acquisition, parity figure, window — because the acquisition rewrites the enemy row from the snapshot the cast read before writing, and a window written ahead of it is carried away by that update.

`spacetimedb/integration/cast.integration.test.ts` casts the shipped taunt card at an enemy and reads the enemy row back, asserting the forced target, its expiry, and that the acquisition did not overwrite it.
The `resetting` clear and the idle acquisition are written inside `enemyTick`, which no unit test drives end to end; they are held by review of the reducer's write sites and by the integration read-back.

## Relations

**Realizes**

- [SYS-003](SYS-003-enemies-aggro-chase-and-attack-under-server-authority.md)

**Related**

- [SW-075](SW-075-a-taunt-sets-its-casters-threat-at-parity-with-the-highest-eligible-standing-on-that-enemy.md) — the other half of what a taunt writes, and what decides whether the taunter still holds the enemy after the window
- [SW-072](SW-072-an-engaged-enemy-switches-target-only-when-a-challenger-beats-the-held-targets-threat-by-ten-percent.md) — the decision this runs ahead of, and the predicate its gate shares
- [SW-010](SW-010-idle-enemy-aggroes-onto-closest-character-in-range.md) — the acquisition this becomes a second path through
- [CON-047](CON-047-acquisition-stays-proximity-based-because-threat-retargets-a-fight-and-never-starts-one.md) — the constraint that acquisition never reads the ledger, which this keeps true by never reading it either
- [SW-085](SW-085-a-card-cooldown-is-enforced-by-the-server-against-its-own-clock.md) — the gate that makes this window's own arithmetic true of any client

## Changes

- **2026-12-28** — The window's safety bound is restated.
  As written, this spec argued the window could never be held continuously
  because it is shorter than the taunt card's own cooldown — but the server
  enforced no cooldown at all, so the claim held only of a client that chose
  to obey its own timer.
  SW-085 now enforces the cooldown in the cast reducer, so the original
  arithmetic is sound again; the description says which spec it rests on
  rather than asserting a bound this one does not establish.
  Nothing about the window, the gate or the eligibility rule changes.
