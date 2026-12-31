# Spiritbound — Balance Reference

Shared numeric reference for `ability-balancer` and `item-balancer`.
This is
where hard-coded constants get a name and a home so they stop drifting
silently between `rules/`, `spacetimedb/src/index.ts`, and this doc.
Every
number below is a **stub pending real playtest data** unless marked
otherwise — treat them as "currently shipped," not "correct forever."

> **Where the numbers actually live.** Drop rates, rarity weights, XP tuning,
> ground-drop lifetime/pickup range, and the enemy AI ranges and speeds are no
> longer constants in `rules/` or `index.ts` — they are **server-operator
> dials in `content/config.json`**, validated at module load by
> `content/validateConfig.ts` (see `ARCH-010`).
> This document explains and
> justifies the shipped values; `content/config.json` **is** the values.
> When
> they disagree, the JSON wins and this file needs updating.

## Character level XP curve

Implemented in `spacetimedb/src/rules/death.ts#computeCharacterLevel`:

```text
level = clamp(1, 50, floor((xp / 80) ^ 0.55))
```

Placeholder power curve.
Design goal (per `GAME_DESIGN.md`): 1–10 fast,
10–30 medium, 30–50 slower, with post-death re-leveling taking ~40–50% of
the original time. **Not yet validated against that goal — pending
playtest.**

## Spirit level (bond XP) curve

Implemented in `spacetimedb/src/rules/death.ts#computeSpiritLevel`:

```text
level = clamp(1, 50, floor(sqrt(bondXp / 100)))
```

Quadratic thresholds — level L costs `100·L²` bond XP: 100 XP = level 1,
10,000 = level 10, 250,000 = the level-50 cap.
Each level costs `100·(2L+1)`
more than the one before: 300 XP for level 2, 9,900 for level 50.

Levelling a spirit is meant to be **costly** — it is account-wide
progression that survives permadeath, so it should outlast many characters
rather than track one.

> Replaces `floor(log10(bondXp + 1) * 17)`, which was documented with these
> same anchors but implemented none of them: it hit the level-50 cap at 872
> bond XP, so one common sacrifice landed the spirit at level 17.

### Sacrifice XP (feeding a card to a spirit)

`spacetimedb/src/rules/death.ts#SACRIFICE_XP` — burning a card of a given
rarity for spirit bond XP:

| Rarity    | XP awarded | Spirit level from this alone |
| --------- | ---------: | ---------------------------: |
| common    |         20 |                            1 |
| uncommon  |        100 |                            1 |
| rare      |        400 |                            2 |
| epic      |      1,600 |                            4 |
| legendary |      6,000 |                            7 |

The 300× legendary-to-common ratio is the point, not the absolute values.
Against the quadratic curve, the legendary-attunement unlock at spirit level
30 costs 90,000 bond XP — thousands of commons, or fifteen legendaries.

### Hand slots by spirit level

`rules/death.ts#computeHandSlots`:

```text
active  = min(10, 2 + floor(spiritLevel * 0.2))   // 2 at level 1 → 10 at level 40
passive = min(5,  1 + floor(spiritLevel * 0.1))   // 1 at level 1 → 5  at level 40
```

### Attunement slots by spirit level (death retention)

`rules/death.ts#computeAttunementSlots` — how many cards of each rarity
survive death if attuned:

```text
common:    min(8, floor(level * 0.6) + 1)
uncommon:  min(6, floor(level * 0.4))
rare:      min(4, floor(level * 0.2))
epic:      min(2, floor(level * 0.08))
legendary: level >= 30 ? 1 : 0
```

Legendary attunement deliberately locked behind spirit level 30 — "you
cannot hoard 10 legendaries."

## Stat conversion anchors

Placeholder — pending playtest.
No numeric conversion rates (e.g. how much
`accuracy` is needed to fully counter a given `evasion`) have been decided
yet beyond the formula shape in `rules/combat.ts` (see below).
Needs real
numbers once combat is played at scale.

## Card balance constants

`spacetimedb/src/rules/combat.ts` — used by `resolveHit` / `resolveHeal`:

| Constant                  | Value | Meaning                                                                                       |
| ------------------------- | ----: | --------------------------------------------------------------------------------------------- |
| `LEVEL_SCALING_PER_LEVEL` |  0.05 | Each character level adds 5% of a card's base power.                                          |
| `CRIT_MULTIPLIER`         |   1.5 | Damage multiplier on a crit roll.                                                             |
| `MAX_GLANCING_REDUCTION`  |  0.20 | Evasion/parry/magic-resist caps at 20% damage reduction — glancing blow, never full negation. |
| `MIN_DAMAGE`              |     1 | Damage floor after all mitigation.                                                            |

Accuracy-vs-avoidance interaction is currently `effectiveAvoidance =
max(0, rawAvoidance - accuracyStat * 0.002)` — the `0.002` conversion rate is
a placeholder, not a tuned value.

## Weapon school affinity

How much of the attacker's `physicalAttack` / `magicAttack` the equipped
main-hand lets through, per school (`SW-069`).
The attack bonus is the character's **whole** stat for the card's school —
every slot's contribution — times this fraction.

**Every `main_hand` item declares both numbers**, required the same way its
geometry is.
Nothing is derived from `weaponSchool`: what a weapon scales is readable beside
what it hits for, and an item that forgot to say is a validation error rather
than a silent default.

| Weapon           | School   | `physicalAffinity` | `magicAffinity` |
| ---------------- | -------- | -----------------: | --------------: |
| Worn Dagger      | physical |                1.0 |             0.1 |
| Notched Falchion | physical |                1.0 |            0.15 |
| Apprentice Staff | magical  |                0.3 |             1.0 |
| Whisperwood Wand | magical  |                0.1 |             1.0 |

The staff passes more physical than the wand because it is a blunt stick and the
wand is a twig; the dagger passes less magic than the falchion because there is
less of it to channel.
Those are authoring choices, which is the point of stating them per weapon.

| `config.json` key                | Value | Meaning                                          |
| -------------------------------- | ----: | ------------------------------------------------ |
| `combat.bareHandedMagicAffinity` |  0.15 | What an **empty hand** passes through for magic. |

Bare-handed physical is `1.0` and not a dial — fists are physical.

**This replaced a boolean, and that is the change worth knowing.**

- The bonus used to be all or nothing on `cardSchool === weaponSchool`.
  Because `magicAttack` aggregates across all ten slots, a caster in full caster
  gear holding a dagger had **every point of it discarded** — not reduced.
  That character now keeps a tenth of it, which is the "traditional weapons
  scale spells poorly" the design wanted rather than "a dagger cancels your
  build".
- Every number here is a first pass.
  They are low enough that a magical main-hand is the obvious caster choice and
  high enough that the rest of the gear is not wasted.
  Nothing has been derived from them.
- Bare-handed magic is deliberately the default rather than `1.0`: holding a
  dagger must never scale a spell worse than holding nothing.
- The bound is `CON-045`: an item's declared affinity is `0.0`–`1.0`
  inclusive, and the config default is strictly below `1.0`, because at `1.0`
  it stops being a default and becomes the rule abolished.
- A weapon declaring `1.0` for both is legal, and **nothing currently makes it
  pay for that.**
  `CON-013`'s stat budget only bites above `geometryWidth > 1.0` and never
  reads an affinity at all, so a narrow weapon could be equally good at both
  schools for free.
  No shipped weapon is, so this is a hole in the authoring rules rather than a
  live balance problem — but it is the one to close before an exceptional weapon
  is written.
- The off-school side may not exceed the on-school side (`CON-045`): a weapon
  favouring the school it is not made of should declare that school instead.
- **`geometryWidth` still taxes a weapon's stat budget for an area its spells
  never receive** (`CON-013`): the Apprentice Staff sits at the 20-point cap
  for a 1.8 width that only its bare swing uses.
  That mismatch is untouched here and is the next thing in this area worth
  fixing.

## Enemy balance values

Chase-AI tuning, shared by every enemy.
These five live in
`content/config.json` under `enemies` and are passed into the pure decision
functions in `rules/enemyAi.ts` as an `EnemyAiTuning` parameter:

| `config.json` key    |   Value | Meaning                                                                           |
| -------------------- | ------: | --------------------------------------------------------------------------------- |
| `aggroRangePx`       |   300px | Distance at which an idle enemy notices a player.                                 |
| `attackRangePx`      |   100px | Distance at which a chasing enemy stops and attacks — see the note below.         |
| `basicAttackSeconds` |    1.2s | Seconds between single-target swings, independent of the cast's own cooldown.     |
| `castRadiusRatio`    |     1.4 | Multiplied by `attackRangePx` for the cast's radius; must exceed 1 (`CON-043`).   |
| `deaggroRangePx`     |   500px | Distance at which a chasing/cooldown enemy gives up and resets.                   |
| `chaseSpeedPxPerSec` | 110px/s | Always slower than the player's 180px/s move speed — a chase is always escapable. |
| `resetSpeedPxPerSec` |  80px/s | Walk-back-to-spawn speed while resetting.                                         |
| `respawnSeconds`     |     15s | Delay before a dead enemy respawns at its spawn point.                            |

> **`attackRangePx` is two dials wearing one name.**
> The config key is the distance a chasing enemy stops at (`decideChasing`).
> The enemy row's column of the same name is the radius of the cast it then
> fires — `_fireCast` damages every character within it, and the client draws it
> as the telegraph circle.
>
> The two are deliberately unequal: the row is seeded at
> `round(attackRangePx × castRadiusRatio)` = **140px**, wider than the 100px the
> enemy walked to.
> They have to be.
> At equal values a character standing where the enemy came to meet them leaves
> the telegraph by moving one pixel, stays inside their own weapon's reach, and
> never takes a cast again — `CON-043`, enforced by the config schema.
> They were unequal by accident before (220 on the row against 180 in the
> config, neither aware of the other), which is how the bug below survived.
>
> The approach distance is also the ceiling on weapon reach: the enemy chooses
> the fighting distance, so a weapon shorter than it cannot answer a stopped
> enemy at all — `CON-042`, asserted in `content/config.test.ts` against the
> shortest shipped `geometryRange` (the Worn Dagger's 120px) and the
> bare-handed 150px.
> It dropped from 180px to 100px when the basic attack started using the
> weapon's own reach (`SW-008`): at 180 the dagger and the falchion could not
> reach the enemy standing in front of them.
>
> Deriving one from the other is a holding position.
> A cast's radius belongs to the ability and an approach distance to the
> archetype; `docs/GAME_DESIGN.md`'s enemy-combat section carries that split.

Two remain code constants in `rules/enemyAi.ts`, because they are not balance
dials — they are tied to the tick loop itself:

| Constant            | Value | Meaning                                        |
| ------------------- | ----: | ---------------------------------------------- |
| `RESET_HP_PER_TICK` | 10 HP | Healed per tick (every 500ms) while resetting. |
| `TICK_SECONDS`      |  0.5s | `enemyTick` cadence.                           |

> **`chaseSpeedPxPerSec` is now operator-editable, and the config schema does
> not enforce `CON-003`** ("chase speed is always slower than player move
> speed").
> The shipped value honours it and `enemyAi.test.ts` asserts that;
> a modified deployment can still break it.
> See `ARCH-010`.

Current seeded enemy stats (`_seedZone1Enemies` / `spawnEnemy`, zone 1):

| Field                   |  Value |
| ----------------------- | -----: |
| `level`                 |      2 |
| `currentHp` / `maxHp`   |    100 |
| `damagePerHit`          |      8 |
| `attackRangePx`         |  140px |
| `attackCooldownSeconds` |   3.0s |
| `castDurationSeconds`   |   1.8s |
| `castShape`             | circle |
| `castDamage`            |     15 |

`attackRangePx` is derived from the config rather than written as a literal:
both seed sites write `ENEMY_CAST_RADIUS_PX`, as described above, because an
undeclared relationship to the AI's own stopping distance was how it came to
be 220 on the row while `decideChasing` used 180.
`damagePerHit` is the swing's damage, landed on the enemy's own target every
`basicAttackSeconds` while the cast is cooling (`SW-070`).
At the shipped 1.2s against a 3s cast cooldown a held character takes roughly
two swings per cast, which is what makes the swing the baseline and the cast the
event — `CON-034` keeps the cast the bigger single number.

`level` drives both the XP reward and the drop-pool gate (see below), and it
is the difficulty signal the spawn path scales by: both insert sites run
`rules/enemyScaling.ts`'s `computeEnemyStats`, so the table above is the
level-2, common-rarity case of a stat line that moves with the level
`spawn_enemy` is given.
Nothing rolls a rarity yet — every spawn is `common` at whatever level it is
given, which is what the spawn director (`STR-013`) still owes the world.

**The archetype the table above is derived from lives in
`content/config.json`** under `enemies`, not here — same treatment as the
drop rates below:

| `config.json` key         | Value | Meaning                                                                            |
| ------------------------- | ----: | ---------------------------------------------------------------------------------- |
| `enemies.baseHp`          |    50 | Zone-1 archetype HP at level 1, common rarity, before level and rarity scaling.    |
| `enemies.baseDamage`      |     4 | The same for one melee swing.                                                      |
| `enemies.castDamageRatio` | 1.875 | How much harder a telegraphed cast lands than a swing — never below 1 (`CON-034`). |

Scaled to the seeded level 2 at common rarity, those reproduce the shipped
100 HP / 8 damage / 15 cast exactly.
They are **zone-1 archetype defaults sitting in an operator dial only until
a real enemy-definition pipeline exists**: when enemy types land they move to
`content/enemies.json` per archetype, and these keys become the fallback.

The cast differential is deliberate and is the telegraph mechanic itself —
if a cast hit for the same as a swing, stepping out of the shape on the
ground would cost the player nothing and gain them nothing.
`CON-034` makes a sub-1.0 ratio unrepresentable rather than merely unwise.

All of the above are first-pass placeholder values, not balanced against
real player stats yet.

## Threat and taunt (who an enemy turns on)

Damage buys attention.
Every hit that resolves adds `damage × threatModifier` to that (enemy,
character) pair's row in `enemy_threat`, the highest row wins an enemy that is
already fighting, and nothing ever decays a row — the ledger is deleted
wholesale when the enemy dies, when it enters `resetting`, and when a reset
lands (`SW-071`, `SW-073`, `CON-046`).
No fight _start_ clears it.
Acquisition takes the closest living character inside `aggroRangePx`, except
while a taunt's forced target is live, in which case it takes that character
instead (`CON-047`, `SW-010`).

**Every number in this section is a placeholder awaiting playtest.**
They were living in code comments only, which is the worst place for a balance
dial to hide; treat them as currently shipped, not as tuned.

| Constant                      | Value | Meaning                                                                                  |
| ----------------------------- | ----: | ---------------------------------------------------------------------------------------- |
| `RETARGET_THREAT_BAND`        |   1.1 | A challenger takes the enemy only by beating the held target's threat by 10% (`SW-072`). |
| `TAUNT_FORCED_TARGET_SECONDS` |     3 | How long a taunt's forced target keeps attacking the caster whatever the ledger says.    |
| `TICK_SECONDS`                |  0.5s | `enemyTick` cadence — how often the targeting decision is re-made.                       |

All three are constants in `spacetimedb/src/rules/enemyAi.ts`, not config
dials: they belong to the targeting decision and to the tick it runs on rather
than to how hard anything hits.

### Why a band is required at all

`enemyTick` re-makes the targeting decision every `TICK_SECONDS` (0.5s, the
constant in the table above).
A challenger sitting level with the held target would therefore take the enemy
on one tick and lose it back on the next, and neither of them would end up
being fought.
`RETARGET_THREAT_BAND = 1.1` is the hysteresis that stops that: inside the
band the held target keeps the enemy, above it the switch is decisive.
It is a ratio rather than a flat margin so the rule means the same thing
whether a fight has produced fifty threat or five thousand.
A held target with no row at all counts as zero, so the first character to
damage a proximity-acquired target takes it, and only characters that are
alive, in the enemy's own zone and within `deaggroRangePx` are offered the
enemy at all.

### Armor carries the dial as an ordinary stat

`threatModifier` is an ordinary `StatBlock` field: base `1.0` from
`computeRaceBase`, stacked additively with every equipped item by `addStats`
(`spacetimedb/src/rules/stats.ts`), and consumed by the damage reducer as
`result.damage * attackerStats.threatModifier`
(`spacetimedb/src/index.ts`).
Armor declares it as a per-piece delta across the five armor slots — `head`,
`chest`, `hands`, `legs`, `boots`:

| Armor weight | `threatModifier` per piece | Full set (5 pieces) |
| ------------ | -------------------------: | ------------------: |
| cloth        |                      -0.04 |                0.80 |
| chain        |              none declared |                1.00 |
| plate        |                      +0.06 |                1.30 |

The full-set figures are `1.0 + 5 × delta`, and they are the ones the story
pins (`STR-019`).
No complete set ships yet — `content/equipment.json` holds four cloth pieces,
three chain and three plate — so 0.80 / 1.00 / 1.30 is arithmetic on the
deltas rather than a loadout a character can wear today.
The equipment schema bounds any single item's `threatModifier` to
`[-0.5, 0.5]` (`content/validateEquipment.ts`), so content can never declare
a modifier big enough to decide who an enemy turns on by itself; that bound is
a safety rail, not a tuning range to spend.

### What a taunt writes

A cast whose card declares `taunt` writes one figure into the caster's own
row and deals no damage at all (`SW-074`, `CON-049`).
The figure is the greatest _damage-earned_ threat any **other** eligible
challenger holds on that enemy, or the caster's own standing if that is larger
(`CON-048` — a taunt never lowers its caster's threat).
That is parity with whoever leads, never above them: `TAUNT_THREAT_MULTIPLIER`
is gone, because the extra twenty percent existed only to clear the `1.1`
band and threat is no longer the mechanism that takes an enemy.
The comparison runs over the same eligibility rule the re-target decision
uses, so a dead, departed or unreachable damage dealer's top row cannot set a
figure nobody living can answer.
The cast also stamps a forced target — a character id and an expiry — onto the
`enemy` row, and that is what takes the enemy: `enemyTick` reads it ahead of
both the proximity acquisition and the threat band, for
`TAUNT_FORCED_TARGET_SECONDS`, and only while the named character is one the
enemy could turn on.
The figure is what decides whether the taunter still holds the enemy once the
window closes: level with the damage leader and inside the `1.1` band, the
taunter keeps it until somebody actually out-damages it.

### A taunt measures damage, and that is why it has no ceiling

The taunt figure reads a challenger's `damageThreat` — the part of its standing
earned by dealing damage — and not the `threat` the enemy's decisions compare.
**That is not a dial either; it is what makes the figure terminate.**

Excluding the caster from the comparison stopped one taunter compounding its
own threat, but two taunters still compounded each other — A writes `1.2 × B`,
B writes `1.2 × A` — and the server enforces no card cooldown to slow that
down.
That exchange used to be bounded by a `TAUNT_THREAT_CEILING` of `1e18`, which
did not fix it.
The frozen target never came from reaching `Infinity`: `pickThreatTarget` asks
`best.threat > currentThreat * RETARGET_THREAT_BAND`, and two rows holding the
same figure fail that whatever the figure is, so a pair pinned at the ceiling
locked an enemy's target exactly as a pair at `Infinity` did.
Worse, `f32` stops registering damage-sized additions to a row somewhere around
`1e9` — nine orders of magnitude below that ceiling — so the ledger went inert
long before the clamp could ever fire, and lowering the ceiling would only have
brought the lock forward.

Measuring from damage removes the feedback rather than bounding its result.
No taunt writes `damageThreat`, so no taunt can read back a figure another
taunt wrote, and parity means no taunt can move the highest standing on the
enemy at all: the exchange settles at each other's real damage instead of
growing, and the figure can never exceed the most damage one character has
dealt to that enemy.
A fight producing fifty to five thousand threat stays far inside what `f32`
represents exactly, so there is nothing left to cap.
The forced target does the taking in the meantime, which is why the figure no
longer has to beat the band on its own — it only has to leave the taunter
level, and the band does the rest.

## Drop rates

**Drop rates now live in `content/config.json`** under `dropRates`, not as
constants in `index.ts`.
Each category carries its own base chance and its
own rarity weight table, which the validator requires to sum to 1.0:

| `config.json` key            | Value |
| ---------------------------- | ----: |
| `dropRates.cards.baseChance` |  0.25 |
| `dropRates.gear.baseChance`  |  0.20 |

| Rarity    | Cards | Gear |
| --------- | ----: | ---: |
| common    |   60% |  65% |
| uncommon  |   25% |  22% |
| rare      |   12% |  10% |
| epic      |    3% |   3% |
| legendary |    0% |   0% |

**Legendary never drops from trash mobs** — the weight is 0 by design; those
are reserved for bosses and dungeon tiers (not yet implemented).
Note that
this is now an operator-editable number: the schema does **not** enforce
`CON-004`, and `content/config.test.ts` is what holds it for the shipped
values (see `ARCH-010`).

`_dropCardFromEnemy` rolls `dropRates.cards.baseChance` per enemy death; on a
hit the eligible pool is `cardDefinition` rows with
`minCharacterLevel <= enemy.level + 2`, then a rarity tier is picked by
weight before sampling within that tier.
`_dropItemFromEnemy` is the
identical shape over `itemDefinition` rows filtered by
`minLevel <= enemy.level + 2`.
If the picked tier has no eligible entries,
selection falls back to the full eligible pool; if that is empty too, the
enemy drops nothing rather than erroring.

**An enemy's rarity does not currently move these odds.** Rarity scales an
enemy's HP and damage (`enemies.rarityMultipliers`, above) and shifts which
drop-table tier a kill is rolled against, but the per-tier weights in the
table above are the same for a legendary enemy as for a common one — a rarer
kill is harder and points higher up the table, not luckier within it.
Whether rarity should also scale the weights is **deferred pending an economy
model**: the weights and the base chances are the only levers on how fast
inventory accumulates, and retuning them without knowing what a card is worth
is guesswork.
This is a known gap, not an oversight.

**Eligibility is keyed to the ENEMY's level, not the killer's** (changed in
`STR-009`, superseding `SW-016`).
Filtering by the killer made a high-level
player a loot multiplier over low-level mobs — the same wolf dropped level-20
gear for a veteran and level-1 gear for a newcomer.
The `+2` is headroom
inside the enemy's own band, so a zone's tier stays reachable.

Ground drops despawn after `drops.despawnSeconds` (60s) from `createdAt`
(swept by `cardDropCleanup`, every 10s).
Pickup requires being within
`drops.pickupRangePx` (80px) — `pickupCard` / `pickupItem`.

**Duplicates are intentional, not a bug.** A second copy of a card you
already own is merge fuel (future merge system) and spirit-sacrifice fodder
(`SACRIFICE_XP` above, live today).
They currently feel like dead weight
only because the merge UI doesn't exist yet — that's a missing feature, not
a reason to suppress duplicate drops.

**Placeholder** — owned by `item-balancer` long-term; not yet tuned against
an economy model.
The percentages above are a first rebalance pass (down
from 70%/40%) to make drops feel earned rather than guaranteed; still
pending real playtest data.

## XP from kills

The reward is **computed per kill**, not stored on the enemy row.
`damageEnemy` calls
`computeXpReward(config.xp.baseMonsterXp, enemy.level, character.level,
config.xp.levelDiffPenalty)` (`rules/leveling.ts`) and grants the result via
the shared `_grantXp(ctx, character, amount)` helper (also used by the public
`grantXp` reducer).

| `config.json` key                         | Value |
| ----------------------------------------- | ----: |
| `xp.baseMonsterXp`                        |   105 |
| `xp.levelDiffPenalty.fullXpWithinLevels`  |     2 |
| `xp.levelDiffPenalty.zeroXpBeyondLevels`  |     8 |
| `xp.levelDiffPenalty.higherLevelBonusCap` |   1.5 |

`baseMonsterXp` is the pacing dial: the character curve
(`SW-021`) fixes the _ratio_ between level thresholds, so this single value
sets how many kills each level costs.
At 105, killing enemies of your own
level:

| Reaching | Kills |
| -------- | ----: |
| level 2  |     3 |
| level 10 |    51 |
| level 50 |   936 |

The level-50 row is the curve's arithmetic, not a reachable route: zone
mastery (`SW-050`) zeroes XP at or above a zone's `maxLevel`, and Hollow Vale
— the only zone content ships — caps at 10.
Progression therefore stops at
~51 kills until a second zone exists.

It was 25, which put level 2 at 12 kills and level 10 at 211 — level 1-10 was
supposed to be the fast stretch and was the slowest thing in the game.
Note
the client duplicates this value in `client/src/xpReward.ts` (`ARCH-011`);
`content/config.test.ts` fails if the two drift.

With `diff = playerLevel - monsterLevel`:

| Situation                    | Reward                                     |
| ---------------------------- | ------------------------------------------ |
| `diff <= 0` (enemy at/above) | `base × (1 + min(cap-1, abs(diff) × 0.1))` |
| `0 < diff <= 2`              | full `base`                                |
| `2 < diff < 8`               | linear falloff from `base` to 0            |
| `diff >= 8`                  | 0 — shown to the player as a grey "No XP"  |

**The above-level bonus is capped at ×1.5 on purpose** (`CON-018`).
Under
permadeath the reward curve is also a risk curve: an uncapped bonus would make
pulling far above your level the fastest progression right up to the death
that ends the character.
The cap keeps fighting up worthwhile without making
it optimal.
At 0.1/level the cap is reached 5 levels above the player.

`_grantXp`:

- increases `character.xp` (per-life, resets on death)
- increases `accountProgress.totalXpAllLives` (never resets, survives death)
- recomputes level via `computeCharacterLevel` (see the character level XP
  curve above) and, on a level increase, refills `currentHp`/`currentMp` to
  the character's max and stamps `character.lastLevelUpAt` — the client
  watches that field to trigger the level-up flash/text.

`baseMonsterXp` is still a single flat number for every enemy — the level
gap scales it, but enemy _difficulty_ tiers (varying HP/damage) do not exist
yet, so a level-2 enemy and a future level-2 elite would pay the same.
That
is the remaining placeholder here.

See `docs/ARCHITECTURE.md` for the two client/server duplications this
feature depends on: the level curve (`ARCH-006`) and `computeXpReward` plus
its config block (`ARCH-011`), which the client needs to render the floating
reward number now that the enemy row no longer carries it.

## Marks (currency)

Marks are the per-life money: earned from kills, held on the `character`
row, and destroyed with it, so a new life starts at zero (`SW-066`,
`CON-041`).
Bag rows are what they buy, and the only thing that does (see below).

`damageEnemy`'s kill path calls
`computeKillMarks(config.currency.marksPerKill, xp)` (`rules/currency.ts`)
and adds the result through the server's `_grantMarks` helper.

| `config.json` key       | Value |
| ----------------------- | ----: |
| `currency.marksPerKill` |     5 |

**This is a first pass, not a tuned number.**

- 5 marks per kill is a working drop, chosen so the loop runs: with no vendor
  and no trade, bag rows are the only thing it is priced against.
- A kill pays marks only when it also pays XP, so zone mastery (`SW-050`)
  and the level-gap falloff gate the money exactly as they gate XP.
- The rate is flat per kill and does not scale with enemy level or rarity —
  the same "every enemy pays the same" placeholder `baseMonsterXp` carries,
  for the same reason.
- `currency.marksPerKill` is validated as a non-negative integer: it is
  written straight into a `u64` column, so a fractional rate would throw
  mid-kill rather than round.

## Bag rows (the marks sink)

A character's bag opens each life at `inventory.startRows` rows and is widened
a row at a time with marks, up to `inventory.maxRows` (`SW-068`).
`decideExpand` (`rules/inventory.ts`) prices and gates the purchase, and the
panel greys its own button out with that same function, re-exported through
`client/src/bagRows.ts`.
Only the four numbers below are duplicated there.

| `config.json` key        | Value |
| ------------------------ | ----: |
| `inventory.startRows`    |     2 |
| `inventory.slotsPerRow`  |     5 |
| `inventory.maxRows`      |     6 |
| `inventory.rowCostMarks` |    25 |

The price of the next row is `rowCostMarks × (rows already bought + 1)`, so at
the shipped numbers the four rows above the starting two cost 25, 50, 75 and
100 — **250 marks, or 50 kills, to reach the full 30 slots.**

**This is a first pass, not a tuned number.**

- The starting ten slots are deliberately tight against a 20% gear drop chance:
  a run that ignores the bag entirely fills it in roughly fifty kills, which is
  about where the first row should start to look worth buying.
- The price climbs by its own base rather than doubling.
  Doubling puts the last row at 400 marks, which in a per-life currency reads as
  unreachable rather than expensive; climbing linearly keeps every row a real
  purchase without making the last one a different game.
- 250 marks for a full bag is a meaningful share of a life, but a life has
  nothing else to spend on.
  When a second sink lands this number is the first one that has to move, not
  the per-kill rate.
- `maxRows` is cross-checked against `startRows` by the config schema: a
  ceiling below the opening size would create a bag above its own maximum and
  refuse every purchase from the first kill.
  `rowCostMarks` may be zero — free rows are an operator's call — but not
  negative.
- `slotsPerRow` is duplicated as `BAG_COLUMNS` in the client, because the grid's
  width is the panel's to choose and a purchased row has to be a rendered row.
  `content/config.test.ts` asserts the two have not drifted.

## Spirit rarity ceiling

`rules/death.ts` — `computeRarityCeiling(spiritLevel)`.
The highest card
rarity a spirit can equip or attune **at all**:

| Spirit level | Ceiling   |
| ------------ | --------- |
| 1–4          | common    |
| 5–11         | uncommon  |
| 12–24        | rare      |
| 25–39        | epic      |
| 40+          | legendary |

These sit deliberately _below_ the attunement thresholds for the same tiers
(a first rare attunement slot arrives around spirit level 10, the legendary
slot at 30, against a legendary ceiling at 40).
The gap is the design: a
player wields a tier for a stretch of levels before they can protect it, so
an above-tier card is a risk before it is an asset.
See `CON-017` and the
"two spirit gates" note in `GAME_DESIGN.md`.

Not yet tuned against playtest data — the step levels are a first pass.

## Race base stats (vertical slice)

`spacetimedb/src/rules/stats.ts#computeRaceBase` — one hard-coded human
placeholder, ignores its `raceId` argument.
When real races land, each one spreads the same total budget across those
primaries its own way, so an unlock is a new way to play and never an increase
in power; `GAME_DESIGN.md` records the rule under Account-Level Milestones.
This is the character's stat
floor before any gear:

| Field                                                 | Value | Field           | Value |
| ----------------------------------------------------- | ----: | --------------- | ----: |
| power / knowledge / will / agility / precision        |    10 | health          |    12 |
| maxHp                                                 |   100 | maxMp           |    60 |
| hpRegen (per second)                                  |   0.5 | mpRegen (per s) |   0.3 |
| moveSpeed / attackSpeed / castingSpeed / healingBoost |   1.0 | everything else |     0 |

**Behavior change:** `startLife` used to grant `100 + level*15` HP and
`50 + level*8` MP (character level scaled starting resources directly).
That placeholder is gone — a fresh character now always starts at exactly
`computeRaceBase(0)`'s maxHp/maxMp (100/60) regardless of level, matching
`GAME_DESIGN.md`'s stat model (Health/Will are race-seeded primaries, not
level-seeded).
Character level now only scales card damage
(`LEVEL_SCALING_PER_LEVEL` above) — HP/MP growth is gear's job.
Flagging
this since it's a real gameplay-feel change, not just plumbing.

## Resource regeneration

`content/config.json#regen` — operator dials, with the rates themselves coming
from effective stats (race base above, plus any gear `hpRegen`/`mpRegen` line):

| Dial                       | Value | Meaning                                 |
| -------------------------- | ----: | --------------------------------------- |
| `regen.tickSeconds`        |     1 | How often `resourceRegen` fires.        |
| `regen.outOfCombatSeconds` |     6 | Quiet span before HP starts recovering. |

**The rates are per second, not per tick.** This is the one number in this
file whose unit changes the mechanic rather than its magnitude: at 0.5 HP/s a
1 s tick pays 1 HP every _other_ tick, and reading it as per-tick doubles
every regen rate in the game.
The tick interval is therefore free to change without retuning a single
rate — which is the point of making it a dial.

**HP waits for quiet; MP does not.** HP recovers only once
`outOfCombatSeconds` have passed since the character last dealt or took
damage; MP recovers continuously, in combat and out.
The asymmetry is deliberate: nothing in the game restores MP on purpose — no
potion, no card, no effect — so gating MP would leave an emptied caster with
no play at all.
Shipping MP-restoring cards is what would let MP's gate be revisited
(`STR-016`, Out of scope).

**Fractional rates survive an `i32` column** by carrying the remainder in a
timestamp rather than a float.
`character` grows three columns — `lastCombatAt`, `lastHpRegenAt`,
`lastMpRegenAt` — and each tick grants `floor(rate × windowSeconds)` and
advances that resource's stamp by exactly the seconds it paid for.
HP's window starts at
`max(lastHpRegenAt, lastCombatAt + outOfCombatSeconds)`, so a fight yields a
zero-length window and there is no backlog to settle on disengage.
See `SW-057` (the gate), `SW-058` (the carry), `CON-037` (never above the
effective maximum, never on a corpse).

## Bare weapon swing (no card)

`spacetimedb/src/index.ts#damageEnemy` — hand slot `-1` means a bare weapon
swing (right-click basic attack, no card cast).
It's fed through the same
`resolveHit` pipeline as a card cast, with `cardBasePower` set to the
attacker's `weaponDamage` stat (0 unarmed) instead of a card's `basePower`,
and `cardSchool`/`cardBaseShape` taken from the equipped main_hand weapon
(defaults: physical, cone, width 0.4, range 150 if bare-handed).

The bare-handed case is no longer the default state of a new character:
`startLife` grants and equips the Worn Dagger on every life (`SW-056`), so a
0-damage swing resolving to `MIN_DAMAGE` is now only reachable by unequipping
on purpose.
Before that, it was what every basic attack did — ~100 right-clicks to kill a
100 HP zone-1 enemy.
This is a
judgment call — `resolveHit` itself doesn't consume `weaponDamage` anywhere
else (card casts still scale off `physicalAttack`/`magicAttack` only, per
`GAME_DESIGN.md`'s stat table), so `weaponDamage` would otherwise be a
dead stat on every weapon in `equipment.json`.

## Ward cards

What a ward adds while it is held in a passive slot (`stats` in `content/cards.json`, `SW-091`).
First pass, not playtested.

| Card         | Rarity   | Level | Stats                         |
| ------------ | -------- | ----: | ----------------------------- |
| Spirit Ward  | common   |     1 | `physicalDef` 3, `magicDef` 3 |
| Lantern Ward | common   |     4 | `maxHp` 20                    |
| Tithe Ward   | uncommon |    10 | `physicalDef` 8, `maxHp` 15   |

- A ward stays below a chest or leg piece of its rarity, because an attuned ward survives death and gear does not.
- Every enemy hit is physical today, so `magicDef` protects from nothing yet.
  A ward must not rely on it alone.
- Defence is flat, so a ward is strongest against many small hits.
  Spirit Ward takes a level 1 enemy's cast from 8 to 5 and a level 10 enemy's from 75 to 72.
- `basePower` is still required on a ward and read by nothing.

## Starter equipment (vertical slice)

`content/equipment.json` — 6 common/uncommon items seeded via `seedItems`.
Gear drops, the equip flow and its min-level gate are all live now; what is
still missing is a stat **budget** table to derive these numbers from, so they
remain first-pass values rather than budget-derived.
Validated only against the
structural rules in `content/validateEquipment.ts` (main_hand needs full
geometry, armorWeight null on weapons/off_hand, evasion < 0.20, moveSpeed <
0.5, epic/legendary stat floors, and the power-vs-area rule below).

| Item              | Slot      | Rarity   | Weight/Geometry              | Stat line                                          |
| ----------------- | --------- | -------- | ---------------------------- | -------------------------------------------------- |
| Worn Dagger       | main_hand | common   | cone, width 0.3, range 120   | weaponDamage 12, physicalAttack 8, attackSpeed 1.1 |
| Apprentice Staff  | main_hand | common   | circle, width 1.8, range 280 | weaponDamage 6, magicAttack 14, castingSpeed 1.1   |
| Leather Cap       | head      | common   | cloth                        | magicDef 8, maxHp 15                               |
| Iron Chestplate   | chest     | common   | plate                        | physicalDef 18, maxHp 30                           |
| Traveller's Boots | boots     | common   | chain                        | moveSpeed 0.08, evasion 0.03                       |
| Spirit Focus      | off_hand  | uncommon | —                            | magicDef 10, magicResist 0.05, maxMp 25            |

The Worn Dagger carries a second job: `startLife` grants and equips it on
every life (`SW-056`), which makes it the only item whose slot and `minLevel`
are load-bearing.
It has to stay a level-1 `main_hand` weapon — `main_hand` is the only slot the
server reads a weapon out of — and `content/equipment.test.ts` pins both, since
nothing in the grant itself could tell a reslotted starter weapon from a
missing one.
Its 12 + 8 stat line is also what sets the opening pace: 21 damage a swing at
level 1, five hits on a 100 HP zone-1 enemy.

**Power-vs-area rule (main_hand only):** if `geometryWidth > 1.0`, then
`weaponDamage + physicalAttack + magicAttack` must not exceed 20.
Apprentice
Staff sits exactly at the boundary (6 + 14 = 20, width 1.8) — the validator
enforces `<= 20` (not a strict `<`) specifically so this starter item stays
legal; tightening this to a strict `<` would retroactively break it.
Flagged
here rather than silently choosing one reading, since it's a real judgment
call `item-balancer` may want to revisit once a real stat budget exists.
