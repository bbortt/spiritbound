**Title**
A taunt sets its caster's threat at parity with the highest eligible standing on that enemy

**Lens**: SW

**Status**: active

**Description**
A cast whose card declares `taunt` writes one figure into the caster's own `enemy_threat` row for that enemy and deals no damage.
The figure is the greatest _damage-earned_ threat any character other than the caster holds on that enemy, counted only over characters the enemy could actually turn on — alive, in the enemy's own zone, within `deaggroRangePx` — or the caster's own current threat on that enemy if that is larger: parity with whoever leads, and never above them.
Each `enemy_threat` row carries its damage-earned standing in `damageThreat` beside the `threat` the enemy's decisions read.
A resolved hit raises both; a taunt raises `threat` alone and leaves `damageThreat` where it is.
The comparison that sets the figure reads `damageThreat`, so no taunt can ever measure a figure another taunt wrote.
The caster's half of the maximum is its `threat`, not its `damageThreat`: a taunt may not undo the standing an earlier taunt earned.
The caster's own row is never part of that comparison: a taunt puts the caster level with everyone else rather than above itself, so re-casting it against an enemy the caster already leads writes the standing back unchanged.
A ledger with no rows, or with no row the enemy can act on, counts as a greatest threat of zero, and rows that are all negative count as zero too — the same zero the re-target band measures its held target from.
A row held by a character the enemy cannot fight — dead, departed, in another zone or beyond `deaggroRangePx` — is skipped rather than measured, so a top row no living fighter can answer cannot set a figure nobody can reach.
The calculation is a pure function in `spacetimedb/src/rules/enemyAi.ts`, beside the other threat rules: it takes the enemy's rows together with what each holder is now (position, zone and liveness), the caster's id, the enemy's own stance and the tuning, and returns the number; the reducer gathers that, writes the number, and inserts the caster's row if it does not exist yet.
The figure is bounded above by standing that damage produced, so it has no ceiling to run away from: repeated casts with no damage between them write the same number back, and the figure can never exceed what the most damaging fighter on that enemy has actually dealt.
The figure is only half of what a taunt writes.
The other half — a forced target with an expiry, stamped onto the `enemy` row after this write — is what takes the enemy; this figure is what decides whether the caster still holds it once that window closes.
Level with the damage leader and inside the `1.1` re-target band, the taunter keeps the enemy after the window for as long as nobody out-damages it, and hands it back the moment somebody does.

**Rationale**
Parity, not a multiplier, is what makes the figure safe to write on every cast.
A taunt that put its caster above the leader would hand the next taunt a higher figure to read from, and two taunters trading casts would feed each other without bound — the runaway this rule has already been rewritten twice to stop, first by measuring from `damageThreat` and then by deleting a ceiling that never reached the bug it was added for.
Taking the maximum instead cannot move the highest standing on the enemy at all: no taunt writes above it, so no later taunt can read a figure an earlier one raised.
That is also what keeps the property the previous rewrite bought: a taunt measures from `damageThreat`, which no taunt moves, so the figure is always what a living fighter has actually dealt rather than what a previous taunt claimed.
Keeping the caster's own row out of the comparison is what makes the first half of that literal: measured against itself, a leading tank would read its own standing back on every cast of a card the server does not cooldown-gate.
Running the comparison through the same eligibility rule the re-target decision uses keeps the figure something a living fighter can answer: a dead or departed damage dealer's row records a fight that has ended, and writing a figure from it would hand the enemy to nobody for the rest of its life.
Measuring the greatest threat from zero matches the band's own clamp, so a ledger entirely in the red reads as zero rather than as a negative.
Writing threat rather than forcing the target used to be the whole of this rule, and the reason given was that a forced write would hand over an enemy the taunter may not be eligible to hold — outside the enemy's zone, or beyond `deaggroRangePx` — so the next tick would undo it, or deaggro an enemy that had just been handed over.
That objection was against a _blind_ write, and it no longer applies: use of the forced target is gated on the eligibility predicate `eligibleThreatChallengers` is already built from, so an enemy is only ever handed to somebody it could turn on, and a transient ineligibility keeps the window instead of spending it.
With the taking moved onto that gated forced target, the multiplier this spec used to carry has nothing left to clear — it existed only because threat was the sole mechanism for taking an enemy — so the figure drops to parity and `TAUNT_THREAT_MULTIPLIER` is removed rather than retuned.
Parity plus the existing `1.1` band is what makes the taunt _stick_ after the window: the taunter is the incumbent at the leader's own figure, and a challenger has to clear the band to take it.

**Verification Description**
`spacetimedb/src/rules/enemyAi.test.ts` unit-tests the pure function against fixed challengers: an empty ledger, the caster already holding the greatest threat, another character holding it, a tie for the greatest, a caster with no row at all, a ledger whose rows are all negative, and a dead, out-of-reach or out-of-zone character holding the highest row.
Each case asserts the exact figure, and every case asserts the figure is never below the caster's own standing and never above the highest eligible standing on the enemy; the leading-caster case asserts the standing is left exactly where it was, and the ineligible-row cases assert the ineligible row is ignored.
Two cases pin the property the parity exists for: a hundred casts traded between two taunters settle at each other's damage rather than growing, and the figure the taunter ends up with leaves `pickThreatTarget` unable to move the enemy until damage actually pulls ahead.
`spacetimedb/integration/cast.integration.test.ts` casts the shipped taunt card at an enemy a second character has already banked threat on, and asserts the caster's row holds exactly that character's threat while that character's own row is untouched.
The branch that skips damage resolution is asserted from the same cast, by the enemy's HP not moving.
The separation of the two halves is asserted directly: a challenger holding a standing well above what it earned by damage sets the figure from the damage half alone, and a caster whose standing is entirely taunt-earned is still raised to it.

## Relations

**Realizes**

- [SYS-003](SYS-003-enemies-aggro-chase-and-attack-under-server-authority.md)

**Related**

- [SW-071](SW-071-damage-dealt-to-an-enemy-accumulates-threat-scaled-by-the-attackers-threat-modifier.md) — the write a taunt sits beside in the same ledger
- [SW-072](SW-072-an-engaged-enemy-switches-target-only-when-a-challenger-beats-the-held-targets-threat-by-ten-percent.md) — the band this figure has to sit inside to keep the enemy after the window
- [SW-074](SW-074-the-effectkind-discriminator-decides-what-a-cast-does-and-absent-means-damage.md) — the branch that routes a cast here
- [CON-046](CON-046-threat-only-grows-within-an-enemys-life-and-nothing-ever-decays-it.md)
- [CON-048](CON-048-a-taunt-never-lowers-its-casters-threat.md)

## Changes

- **2026-12-27** — The comparison now reads a challenger's damage-earned
  threat, held in a new `damageThreat` column, instead of the standing the
  enemy's decisions read, and `TAUNT_THREAT_CEILING` is removed rather than
  retuned.
  The clamp did not fix the bug it was added for.
  It stopped the column reaching `Infinity`, but the frozen target came from
  two rows holding the _same_ figure under a ratio band, not from infinity
  specifically: `pickThreatTarget` asks `best.threat > currentThreat × 1.1`,
  which is false for `1e18 > 1e18 × 1.1` exactly as it is for
  `Infinity > Infinity × 1.1`.
  Two taunters trading casts therefore still locked an enemy's target, now at
  the ceiling instead of at infinity, and the `f32` column stops registering
  damage-sized additions around `1e9` — nine orders below the ceiling — so the
  ledger went inert well before the clamp could fire at all.
  Lowering the ceiling would only have brought the lock forward.
  Measuring from damage removes the feedback that produced the runaway, so
  there is nothing left to bound.
  The description, the rationale and the verification description follow the
  new comparison; the title and the id are unchanged, since the decision it
  names — twenty percent above the next figure, never below the caster's own
  standing — is still the one the code makes.

- **2026-12-26** — The figure is now held under `TAUNT_THREAT_CEILING`, an
  overflow guard rather than a balance dial.
  Excluding the caster stopped one taunter compounding its own threat, but two
  casters still compound each other — A writes `1.2 × B`, B writes `1.2 × A`
  — and the server enforces no card cooldown to slow that down, so a long
  enough fight drove both rows to `Infinity` in the `f32` column.
  From there the re-target comparison reads `Infinity > Infinity`, which is
  false, so the enemy's target could never change again and damage stopped
  mattering at all.
  The description, the rationale and the verification description follow the
  clamp; the title and the id are unchanged, since the decision it names —
  twenty percent above the next figure, never below the caster's own standing —
  is still the one the code makes, now bounded.

- **2026-12-26** — The figure is now the greatest threat held by a character
  other than the caster who is also eligible to be turned on, instead of the
  greatest threat on the enemy whatever it is.
  Repeated casts were multiplying a leading caster's own threat without bound
  (100 → 120 → 144 → …) because the caster's own row was its own comparison,
  and a top row held by a dead, departed or unreachable character was
  multiplied into a number no living fighter could beat, so the enemy could
  never be won back.
  The description, the rationale and the verification description follow the
  narrowed comparison; the title and the id are unchanged, since the decision
  it names — twenty percent above the next figure, never below the caster's own
  standing — is still the one the code makes.

- **2026-12-27** — The figure drops from `1.2 ×` the highest eligible standing to parity with it, `TAUNT_THREAT_MULTIPLIER` is removed, and the spec's title and slug follow the decision the code now makes.
  The multiplier existed only because threat was the sole mechanism for taking an enemy: once a taunt also stamps a gated forced target onto the `enemy` row, there is nothing for the extra twenty percent to clear.
  Parity cannot compound, which is the property the previous two rewrites were protecting — the figure is bounded above by standing that damage produced, so no taunt can move it.
  The rationale's argument _against_ forced targeting is reversed rather than deleted: it was an objection to a blind write, and use of the forced target is now gated on the eligibility predicate `eligibleThreatChallengers` is built from.
  The description, the rationale and the verification description follow all three changes; the title and the slug are renamed, since the decision they name — twenty percent above — is no longer the one the code makes.
