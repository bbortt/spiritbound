# Spiritbound — Architecture Decisions

ADR-style record of system-structure decisions: where logic lives, how systems
communicate, and what's deliberately deferred.
Owned by the `architect` skill.
Gameplay _numbers_ live in `BALANCE.md`; table shapes live in `DATA_MODEL.puml`.
This file explains _why_ the structure looks the way it does.

---

## SpacetimeDB + TypeScript modules chosen over a Java backend — 2026

**Context:** Needed a real-time multiplayer backend with networking,
subscriptions, and persistence built in, without hand-rolling concurrent I/O.
**Decision:** SpacetimeDB with TypeScript server modules (beta), one language
end-to-end (client + server).
**Consequences:** Auto-generated typed client bindings, reducer/transaction
model instead of arbitrary request handlers.
Risk: TS modules are beta
(performance caveats), and the module is locked to the reducer model.
Hedge:
keep reducers thin so the module could be ported to Rust/C# later if needed.

## Thin reducers, pure rules functions — 2026

**Context:** Reducers are the only way to mutate SpacetimeDB tables, but
mixing game-rule math directly into reducer bodies makes rules hard to test
and impossible to reuse outside the module (e.g. for client-side prediction
or unit tests).
**Decision:** Reducers in `spacetimedb/src/index.ts` do only: validate input,
call a pure function in `spacetimedb/src/rules/*.ts`, write the result to
tables.
All scaling, retention, and hit-resolution math lives in `rules/` and
takes/returns plain data — no SpacetimeDB imports, no side effects.
**Consequences:** Rules functions (`resolveHit`, `computeRetention`,
`computeSpiritLevel`, etc.) are unit-testable in isolation and portable off
SpacetimeDB if the backend ever changes.
Costs a small amount of
indirection (reducer → rules call → write) for every mutation.

## Login server deferred — 2026

**Context:** Spiritbound needs accounts, sessions, and credential handling,
but SpacetimeDB's beta TS modules are not where you want to keep auth secrets.
**Decision:** A separate, conventional login/auth service is planned but not
yet built.
For now, the game module trusts SpacetimeDB's connection
`Identity` directly (`ctx.sender`) as if it were already a verified identity.
**Consequences:** Fast to prototype the vertical slice without standing up a
second service.
Risk: there is currently no real credential layer — anyone
who can open a SpacetimeDB connection is "logged in" as that identity.
This
must be closed before any real deployment; the seam is `ctx.sender`, so
swapping in verified identities later shouldn't require reworking reducers.

## Client-side hit detection, server-side damage application — 2026

**Context:** Combat is cursor-aimed (PoE-style); geometric hit detection
(cone/line/arc/circle vs. target position) is naturally cheap and immediate
on the client, but trusting the client with damage numbers would make the
server non-authoritative.
**Decision:** The client determines _whether_ an attack geometrically
connects (aim vs. shape vs. target position) and tells the server "this target was hit."
The server (via `rules/combat.ts#resolveHit`) is the sole
authority on _how much_ damage that translates to — level scaling, defense,
avoidance, crit — and is the only thing that writes to `currentHp`.
**Consequences:** Matches the design pillar "hitting is skill, mitigation is stats."
Client can never inflate its own damage.
Costs one extra round-trip
per landed hit (client confirms geometry → server resolves damage) versus a
fully client-authoritative model.

## Enemy AI as a server-authoritative scheduled tick — 2026

**Context:** Enemies need to chase, telegraph, and attack players without any
per-enemy client trust, and without the server needing a continuous
per-frame simulation loop (which SpacetimeDB reducers aren't built for).
**Decision:** A single repeating scheduled reducer, `enemyTick`, fires every
500ms (`enemyTickSchedule`, an Interval schedule that never deletes its row)
and steps every enemy through a five-state machine
(`idle → chasing → casting → cooldown → resetting`) stored on the `Enemy`
row itself (`aggroState`).
Death triggers a one-shot `enemyRespawnSchedule`
15s later.
**Consequences:** All enemy behavior is server state the client can only
read and interpolate between ticks — no client authority over aggro, damage
timing, or positioning.
Coarser time resolution (500ms) than a per-frame
simulation, which is an accepted tradeoff for correctness and simplicity.

## Telegraph is client-visual-only; server owns cast damage — 2026

**Context:** Players need to _see_ an incoming enemy attack (cast bar, ground
AoE indicator) far enough ahead to react, per the "preparation over
reaction" pillar — but that telegraph must never be something the client can
spoof or suppress to avoid damage.
**Decision:** The server tracks `castStartedAt` / `castDurationSeconds` on
the `Enemy` row and fires the actual damage (`_fireCast`, hits every
character within `attackRangePx`) purely server-side once the duration
elapses.
The client only renders a countdown/indicator from the same
replicated fields — it has no ability to alter whether or how much damage
lands.
**Consequences:** Same trust boundary as basic combat: client renders,
server decides.
The visual telegraph and the damage window are guaranteed to
agree because both derive from the same server-owned timestamp.

## Card drops as a transient table with scheduled cleanup — 2026

**Context:** Ground loot needs to appear, be visible to every player in the
zone, be pickable up once, and disappear after a timeout — without relying
on any client's clock.
**Decision:** `CardDrop` is a real table (not a client-side ephemeral
object).
A repeating `cardDropCleanupSchedule` reducer runs every 10s and
deletes any drop older than 60s by comparing `createdAt` against
`ctx.timestamp`.
Pickup (`pickupCard`) is itself a reducer that validates
zone + 80px proximity before granting the card and deleting the row.
**Consequences:** Despawn timing and pickup eligibility are both
server-authoritative and consistent for every observer — no client can see a
drop that's already gone, or grab one out of range.
Costs a small, constant
per-tick table scan in the cleanup reducer (acceptable at current scale).

**Extended to items — 2026:** `ItemDrop` follows the identical pattern
(`_dropItemFromEnemy`, 40% independent roll, `pickupItem`).
Rather than a
second scheduled reducer, `cardDropCleanup` was extended to sweep both
tables in the same 10s tick — one schedule, one age check, applied twice.

## ItemInstance/EquippedItem made public for the inventory UI — 2026

**Context:** The previous session deliberately made `itemInstance` and
`equippedItem` `public: false` ("character-owned, private").
Building
InventoryPanel/CharacterSheet requires the client to subscribe to a
character's own bag and gear, but this SDK's `public: false` means _no_
client subscription at all — there's no way to expose rows to only their
owner that way.
**Decision:** Flip both tables to `public: true`, matching the existing
`cardInstance`/`equippedCard` precedent (also owned-but-public, with the
client filtering to `ownerCharacterId === localCharacter.characterId` /
`characterId === ...` itself in `GameScene.ts`).
No row-level security is
applied.
**Consequences:** Any connected client can subscribe to every character's
bag and equipped gear, not just their own — the same exposure `cardInstance`
already had, so this isn't a new class of leak for this codebase, just
extending an accepted one.
The SDK does support real server-enforced
row-level security (`schema().clientVisibilityFilter.sql(...)`, found via
`node_modules/spacetimedb/src/server/schema.ts`) that could scope this to
`owner_character_id`'s account — not applied here to keep this change small
and consistent with the existing pattern; worth revisiting before anything
beyond a local vertical slice ships.

## Client-side effectiveStats duplication (CharacterSheet) — 2026

**Context:** `effective_stats` is explicitly a derived value that's "computed
in rules/ and never stored" (see this file's header comment on
`index.ts`).
CharacterSheet needs to show a stat total, but SpacetimeDB has
no query-style RPC — only table subscriptions and reducer calls — so there
is no way for the client to ask the server "what are my effective stats"
without the server writing them to a row (which the architecture rule
forbids).
**Decision:** `client/src/effectiveStats.ts` re-implements
`rules/stats.ts#computeRaceBase`/`computeEffectiveStats` byte-for-byte in
TypeScript, imported by both `CharacterSheet.ts` and `GameScene.ts` (for the
top HP/MP HUD bar, which — before this change — used a stale
`100 + level*15` formula left over from before gear-based stats existed).
**Consequences:** Two copies of the same pure math, one per language
boundary, with no compiler or test enforcing they match — a real
sync-by-hand risk if `rules/stats.ts` changes.
This is not a new pattern:
`CollectionPanel.ts` already duplicates `computeHandSlots`/
`computeAttunementSlots` from `rules/death.ts` with different (drifted)
numbers, which this change did not touch or fix — flagging it here since
it's now a second instance of the same risk class.
If this keeps
recurring, worth a real fix (e.g. a reducer that returns computed values
via its own dedicated row, or a shared package built from `rules/`).

## Client-side computeCharacterLevel duplication (XP bar) — 2026

**Context:** The client needs to render an XP bar (current level's progress
toward the next) and detect level-ups reactively, but — same constraint as
the `effectiveStats` ADR above — SpacetimeDB has no query-style RPC, only
table subscriptions and reducer calls, and the architecture rule is that
derived values (a level computed from XP) are never stored on a row.
The
server does store `character.xp` and now `character.level`/
`lastLevelUpAt` directly (since level is checked and written by `_grantXp`
on every kill), but the _thresholds_ (how much XP each level boundary
needs) are only known by evaluating `computeCharacterLevel` — the client
has no way to ask the server "how much XP until level 6."
**Decision:** `client/src/levelCurve.ts` duplicates
`rules/death.ts#computeCharacterLevel` byte-for-byte, then derives
`xpForLevel` (binary search over the duplicated function, rather than
hand-inverting the curve as a second formula) and `xpProgress` (current
level + XP band) on top of it.
Both copies carry a comment pointing at the
other file.
**Consequences:** A second sync-by-hand risk of the same class as the
`effectiveStats` duplication — if `rules/death.ts#computeCharacterLevel`'s
curve shape changes, the client's XP bar will silently show wrong
thresholds until someone remembers to copy the change over.
Deriving
`xpForLevel` by binary search (instead of algebraically inverting the
curve) means at least the _inversion_ can never drift even if the curve
itself does — only the one duplicated function needs to stay in sync, not
two independently-written ones.
Same long-term fix as the `effectiveStats`
entry: a shared package built from `rules/`, or a server-computed row, if
this pattern keeps recurring (it's now the third instance, alongside
`effectiveStats.ts` and `CollectionPanel.ts`'s drifted hand-slot copy).

## HP/MP refill on level-up implemented server-side, not client-side — 2026

**Context:** The level-up feature spec described HP/MP refill under a
"CLIENT" heading (alongside the level-up VFX), but `currentHp`/`currentMp`
are permadeath-sensitive values that only the server may write, per the
"client renders, server decides" trust boundary established for combat
above.
**Decision:** The refill happens inside `_grantXp` (server-side,
`index.ts`) at the moment a level-up is detected — `currentHp`/`currentMp`
are set to the character's new max via `buildEffectiveStats`, in the same
write as the XP/level/`lastLevelUpAt` update.
The client only reacts to the
resulting `character` row change (already full HP/MP by the time it sees
the update) to play the refill visually; it never computes or requests the
refill itself.
**Consequences:** A deliberate deviation from the literal spec wording,
consistent with every other HP-writing path in this codebase (combat,
gear-swap rescaling).
Keeps the invariant "only the server ever writes
currentHp/currentMp" exception-free.

## Content pipeline: cards.json is the single source of truth — 2026

**Context:** Card definitions need to be authored by a human (or
`ability-balancer`), validated against balance rules, and reliably pushed
into the `cardDefinition` table without ever going stale relative to the
file.
**Decision:** `content/cards.json` is parsed and checked by a Zod schema plus
cross-field rules (`content/validate.ts` — e.g. legendary cards must have
`minLevel >= 35`), covered by `content/cards.test.ts` (vitest), then upserted
into `cardDefinition` by the `seedCards` reducer using **slug as the
idempotency key** (`ctx.db.cardDefinition.slug.find(card.slug)` decides
insert vs. update). `site/_data/cards.json` is a synced copy (via
`site:sync-cards`) so the player-facing Jekyll site's card pages are
generated from the same source.
**Consequences:** Cards can never be hand-edited directly into the database
— every change goes through the file → validator → seeder path, so
`content/cards.json` and the live `cardDefinition` table (and the public
site) can't silently diverge.
Re-running the seeder is always safe
(idempotent upsert, not append).

## Gear stats wired into combat via resolveHit — 2026

**Context:** `rules/combat.ts#resolveHit` and the `itemDefinition`/
`itemInstance`/`equippedItem` tables existed, but nothing called
`resolveHit` — `damageEnemy` and `applyDamage` took a client-computed flat
`damage` number and subtracted it directly from HP, and the enemy's
telegraphed cast (`_fireCast`) did the same.
This meant gear stats had zero
effect on combat, and (per the "client renders, server decides" ADR above)
the server wasn't actually deciding damage at all.
**Decision:** `rules/stats.ts` adds `computeRaceBase`/`computeEffectiveStats`
(pure, race base + additive gear). `index.ts#buildEffectiveStats(ctx, char)`
reads a character's `equippedItem` rows and derives their live `StatBlock`
on every hit — never stored. `damageEnemy` now takes `cardDefId` (0 = bare
weapon swing) instead of a damage number; `_fireCast` and `applyDamage`
route through a shared `_resolveAndApplyDamage` helper.
All three now call
`resolveHit` with the real attacker/defender `StatBlock`s.
**Consequences:** Client can no longer dictate damage — `GameScene.ts`'s two
`damageEnemy` call sites now send only `cardDefId`, matching the existing
hit-detection trust boundary (client confirms geometric connection, server
resolves damage).
Enemies still have no `StatBlock` of their own (flat
`castDamage`/`damagePerHit`), so `EMPTY_STAT_BLOCK` stands in as their
attacker/defender stats until enemies get real stats. `equipItem`/
`unequipItem` (new) recompute maxHp/maxMp and proportionally rescale
current HP/MP around every gear change, via `_withProportionalResourceUpdate`.

**Extended to equipment — 2026:** `content/equipment.json` follows the
identical pattern (`content/validateEquipment.ts` Zod schema + cross-item
rules, `content/equipment.test.ts`, `seedItems` reducer upserting
`itemDefinition` by slug).
One structural difference: the node:fs-touching
`loadEquipment()` (and cards' `loadCards()`) live in a separate loader file
(`equipmentLoader.ts` / `loader.ts`) from the pure Zod/validation code —
`spacetimedb/src/index.ts` imports only the pure `parseEquipment`/`parseCards`
functions, so esbuild's tree-shaking can drop `node:fs` from the bundle
entirely.
SpacetimeDB's JS runtime has no `node:fs`, so a single-file version
that mixed the two failed at publish time with `Could not find module
"node:fs"` — the split is load-bearing, not just style.

## clew spec retrofit: drops.ts and enemyAi.ts extracted from index.ts — 2026

**Context:** Adopting `clew` for spec-to-code traceability (see
`docs/spec/architecture.md`) required every SW/CON spec to anchor to real,
testable code.
Two areas of game-rule math were living directly inside
`index.ts` reducers, coupled to `ctx`/`ctx.random()`, in violation of this
file's own "thin reducers, pure rules functions" rule (see above): the
drop-roll rarity-weighting/level-gating logic, and the enemy aggro/chase/
telegraph/reset state machine.
**Decision:** Extracted both into new pure-function modules —
`spacetimedb/src/rules/drops.ts` (`pickWeightedRarity`, `pickLevelAndRarityGated`,
`CARD_DROP_CHANCE`/`ITEM_DROP_CHANCE`/`RARITY_DROP_WEIGHTS`, randomness taken
as parameters rather than read from `ctx`) and `spacetimedb/src/rules/enemyAi.ts`
(`findClosestInRange`, `decideChasing`, `hasCastElapsed`, `decideCooldown`,
`decideResetting`, plus the already-pure `distSq`/`moveToward`, with "now"
and every position/timing value passed in rather than read from
`ctx.timestamp`). `index.ts`'s `_dropCardFromEnemy`/`_dropItemFromEnemy` and
`enemyTick` now call into these instead of containing the logic inline.
**Consequences:** Both modules are now unit-tested
(`rules/drops.test.ts`, `rules/enemyAi.test.ts`) the same way `rules/combat.ts`
and `rules/death.ts` already were — closing what had been an
architecture-rule violation with no test coverage at all.
No behavior change;
this was a pure extraction, verified by the full test suite staying green and
the esbuild bundle still producing byte-identical `node:fs`-free output.

## CollectionPanel's hand-slot/attunement duplicate was drifted — found and fixed — 2026

**Context:** While anchoring the Hand/Card Management specs, `client/src/ui/
CollectionPanel.ts` was found to carry its own local `computeHandSlots`/
`computeAttunementSlots` functions — a _fourth_ instance of the client/server
duplication-risk class (alongside `effectiveStats.ts`, `levelCurve.ts`, and
now this one) — whose formulas no longer matched `rules/death.ts` (e.g. at
spirit level 1, the client said 3 active slots; the server says 2) and whose
`computeAttunementSlots` returned a single combined number instead of the
server's real per-rarity breakdown.
The panel's own attunement-budget display
(`rarityBudget`) also hardcoded fixed per-rarity caps (`Common: 3, Uncommon:
2, ...`) unrelated to spirit level entirely.
**Decision:** Corrected and extracted the duplicate into `client/src/
handSlots.ts`, matching `rules/death.ts` exactly (including the real
per-rarity `AttunementSlots` shape); `CollectionPanel.ts` now imports from it,
derives `rarityBudget` from the real per-rarity slots, and its `canAttune`
check was fixed to gate per-rarity (matching the server's `toggleAttune`)
rather than against a single combined total.
**Consequences:** A real, previously-unnoticed UI bug (wrong slot counts,
wrong attune-availability decisions once spirit level or card rarity mix
diverged from the hardcoded assumptions) — not just a documentation gap.
Fixed as part of the same change that made it testable
(`client/src/handSlots.test.ts` cross-checks the corrected client copy
against `rules/death.ts`'s real output), consistent with the existing
`effectiveStats.ts`/`levelCurve.ts` duplication pattern.

## `content/config.json` splits operator configuration from authored content — 2026

**Context:** Every balance dial lived in code: `CARD_DROP_CHANCE`/
`ITEM_DROP_CHANCE`/`RARITY_DROP_WEIGHTS` in `rules/drops.ts`, the aggro/attack/
deaggro ranges and chase/reset speeds in `rules/enemyAi.ts`, and the 60s
despawn / 80px pickup / 15s respawn literals inline in `index.ts`.
Retuning a
server therefore meant editing TypeScript and republishing — which makes a
"custom server" not meaningfully custom.
`content/` already held authored
content (`cards.json`, `equipment.json`) with a validator/loader pipeline, so
the question was whether operator dials belong in the same place.

**Decision:** They do, but as a distinct _kind_ of file with a different owner.
`content/` now holds two kinds:

- **content** — `cards.json`, `equipment.json`.
  Authored by designers, seeded
  into tables, changed by a content pull request.
- **operator configuration** — `config.json`.
  Balance dials a server operator
  is expected to edit on their own deployment.
  Never seeded; read straight
  into the module's runtime constants.

Both go through the same discipline: a Zod schema in a pure validator
(`validateConfig.ts`), a `node:fs` loader split out per the existing
tree-shaking decision (`configLoader.ts`), validation at module load, and a
throw that stops the module rather than a warning that lets it run.

The pure rule modules do **not** import the config.
`rules/drops.ts` takes a
`RarityWeights` argument; `rules/enemyAi.ts` takes an `EnemyAiTuning`
argument; `rules/leveling.ts` takes a `LevelDiffTuning` argument.
`index.ts` —
the one place that already owns runtime wiring — loads the config once at
module init and passes the values in.

**Consequences:** A server operator can retune the economy without forking the
code, and `BALANCE.md` finally has a single file to point at instead of three
modules.
Keeping the rules parameterised rather than letting them read a config
singleton preserves what the testing contract depends on: a rule function's
output is a function of its arguments, so a test fixes the tuning instead of
the process's environment.

The cost, recorded rather than resolved: **two constraints that used to be
guaranteed by code are now numbers in a file an operator may edit, and the
schema does not enforce either.** `CON-003` (chase speed always under the
player's move speed) and `CON-004` (zero legendary drop weight) were both
code-level invariants; they are now `config.json` values.
The shipped config
honours both, and `enemyAi.test.ts` and `config.test.ts` assert that it does —
so this repository's own values stay correct.
What is gone is the guarantee
for a _modified_ deployment.
Adding schema-level guards for both would close
it, and is a deliberate follow-up decision rather than an oversight (see
`STR-009`'s Out of scope).

## The client duplicates `computeXpReward` to render the floating XP number — 2026

**Context:** The floating "+N XP" text read `enemy.xpReward` straight off the
row.
Once the reward scales by the player-to-enemy level gap, that column no
longer holds the number that was granted — the reward depends on _who_ killed
the enemy — so it was removed from the table entirely, leaving the client with
no source for the value.
Rows carry state; they do not carry the outcome of a
reducer call.

**Decision:** Duplicate it.
`client/src/xpReward.ts` carries a byte-for-byte
copy of `rules/leveling.ts#computeXpReward` plus a copy of the `xp` block of
`config.json`, and the client computes the number from the enemy row's `level`
and the local character's level.

The alternatives were worse.
Writing the granted amount back to the enemy row
would store a derived, per-killer value on a shared row — exactly what
`index.ts`'s own header forbids.
Shipping the operator's balance file to every
browser for one number is disproportionate.
Duplication is the pattern this
codebase has already chosen twice at the same boundary
(`client/src/levelCurve.ts`, `client/src/handSlots.ts`), and it is the one with
a precedent for keeping the copies honest.

**Consequences:** A fourth hand-synced duplicate, with the usual drift risk —
mitigated the same way as the others: `client/src/xpReward.test.ts` sweeps
every level pair from 1–50 and asserts the client's output equals the server
function's, and `content/config.test.ts` asserts the client's copied `xp`
block still matches the shipped `config.json`.
That second check is the one
that actually bites: a retuned config nobody mirrored into the client would
otherwise make the floating number silently disagree with the XP granted.
It
lives on the content side because the client's `tsconfig` cannot see the
`node:fs` loader.

## The client reads a card's effect theme from the content file — 2026

**Context:** A card's theme decides only how its cast looks.
The server has no use for it, and the effect preview page needs it without a database.

**Decision:** The client imports `content/cards.json` and looks the theme up by slug (`client/src/castEffects.ts`).
`card_definition` gets no column for it.
Everything that affects the game still comes from the subscribed row.

**Consequences:** No schema change and no new bindings.
A browser tab older than the database draws a card it does not know as a plain white outline until it is reloaded.

## A hit is resolved at once and shown on impact — 2026

**Context:** Damage appeared the moment a card was cast, before its effect reached the enemy.

**Decision:** The server still resolves the hit immediately.
The client holds the damage number, the HP bar and the death until the effect arrives, at most 200 ms after the cast (`client/src/heldHits.ts`).
Damage to the player and enemy warnings are never held.

**Consequences:** Aim still decides at the moment of the cast.
Loot, marks and the XP bar are not held, so they can change a moment before the enemy is seen to die.

## The world is drawn at a fixed oblique angle — 2026

**Context:** The art is 2.5D, but the game drew it over a plain top-down plane, and the documents said both "top-down" and "isometric".
Areas on the ground looked wrong, and figures overlapped in the order they were created.

**Decision:** The view is oblique and does not rotate: x stays, and y is drawn at 0.65 (`client/src/worldView.ts`, `ARCH-020`).
The value was chosen by eye on `/preview.html` against the real art, from 0.85, 0.65 and 0.50.
What lies on the ground is squashed; figures and props stand upright at their projected position and are sorted by it.
The simulation, the hit test and the server stay in plain world coordinates and do not know the factor.

True top-down was rejected because it would discard the existing art, and isometric because it needs a new renderer and new art.

**Consequences:** Movement speed is unchanged, but walking north or south covers fewer pixels.
A click or an aim must go through `cursorToWorld`; Phaser's own `pointer.worldX` and `worldY` are not world coordinates any more.
Code never reads a position back from a drawn object.
The whole tile layer is squashed, including cliff faces and walls, which are vertical and should keep their height.
That stays until they are drawn as props.

## Wards are data, triggered passives will be listeners — 2026

**Context:** A passive card is either a ward, which is always on, or triggered, which reacts to an event.
One listener mechanism for both was considered.

**Decision:** A ward is stat modifiers and nothing else, and joins race base and gear in the one sum (`SW-091`).
Effective stats are computed on every read, so a listener that adds a ward's stats on equip would keep a second copy that can go stale.
`equippedPassives` in `index.ts` is the one place that finds a character's held passives.

Triggered passives are not built, because no card needs one yet.
The intended shape is a registry of pure handlers in `rules/`, each named by the event it reacts to (a kill, a hit taken, a lethal hit).
The reducers call it at those points with the result of `equippedPassives`.
A handler returns effects and never writes a table, handlers run in slot order, and an effect caused by a passive triggers no further passive.

**Consequences:** A new ward is an entry in `content/cards.json` and needs no code.
A Hand change goes through the same HP and MP rescale as a gear change (`SW-003`).

## Non-player clients are probes, never authority — 2026

**Context:** A recurring proposal is to move automatic gameplay out of the
module and into connected clients "with a purpose" — one client per enemy,
or one process driving many — on the reasoning that SpacetimeDB handles
concurrent connections very well, and that an NPC is conceptually just
another participant.
The same shape would cover neutral NPCs (#105) and
anything else that acts without a human behind it.

#122 already answered half of this, from the design side only.
Its Purpose A
(bots as inhabitants, so a thin world reads as populated) was dropped by
owner decision: a crowd of imitations makes Pillar 5's "game for friends"
harder to trust, not easier, so bots are "for probes, not for filling the
world."
What survived is Purpose B — a headless client over the real
generated bindings, as the first automated coverage the client has ever had.
That decision settled those particular bots on design grounds and left the
_structural_ rule unstated, which is the thing a future proposal would
actually be measured against.

**Decision:** The boundary is **authority, not computation.**
The module is
the only thing that decides; a connected process may compute, observe, and
ask.
This generalises a rule the project already holds for the browser —
`docs/spec/architecture.md` has the client "render and request", never
deciding an outcome that matters for permadeath — to a process with no human
behind it, which is the case neither document covered.

- **Inside the module:** anything that writes gameplay state, anything that
  must be atomic with the read it was decided from, and anything a cheater
  would want to control.
  Enemy aggro/chase/telegraph/cast damage
  (`ARCH-004`'s `enemyTick`), drops, respawn, the spawn director and boss
  cycle (`STR-013`, not yet wired — #97).
- **Outside, advisory only:** work that is expensive, slow,
  non-deterministic, or needs libraries the module's JS runtime does not
  have — navmesh pathfinding, LLM-driven dialogue, long-horizon planning,
  analytics.
  Such a process subscribes like any client, writes an _intent_
  through a reducer, and the module validates and executes or refuses it.
  It never writes a row.
- **No non-player client gets a capability a player's client does not have**
  — #122's own "Out of scope" already says this for probes; it is hereby the
  rule for every such client.

The test for which side something belongs on: **if this process crashes,
lies, or is replaced by a hostile one, does the world become _wrong_, or do
NPCs merely become _dumber_?**
Wrong means it belongs in the module.

Three reasons, in the order they bind:

1. **There is no credential layer to hold a privileged identity.**
   Per the
   "Login server deferred" decision above, anyone who can open a connection
   is "logged in" as that identity.
   An authoritative agent therefore needs
   either a privileged key that must never leak, or an ordinary identity —
   in which case any player can impersonate an enemy.
   This is not
   hypothetical: `spawn_enemy` is a public reducer whose caller-supplied
   `level` set HP and damage until #193 bounded it by the zone's ceiling —
   and it is still public afterwards, bounded rather than restricted, beside
   three sibling seed reducers (`seedCards`, `seedItems`, `seedZones`) whose
   own `TODO`s park the same owner restriction "before shipping to
   production".
   Every authoritative external agent multiplies that surface
   in a permadeath game.
2. **Connections are not parallel writes.**
   Every reducer call is a
   serialized transaction against the module.
   Two hundred enemy clients
   each calling in every 500 ms is four hundred tiny transactions per second
   competing for one log, versus a single `enemyTick` doing the same work in
   one transaction with an atomic read-decide-write.
   The external shape is
   strictly more total work, and it adds subscription lag: the agent decides
   against state a round-trip old and commits against newer state.
   `ARCH-004` already accepted 500 ms coarseness to buy correctness; this
   would trade that back.
3. **If the module is the bottleneck, the answer is a Rust module, not Rust
   clients.**
   That is the hedge the very first decision in this file bought
   ("keep reducers thin so the module could be ported to Rust/C# later"),
   and sharding the tick per zone — which `STR-013` already specifies for
   the director — comes before that.
   A Rust client buys the same language and
   opens the trust hole; a Rust module buys the language and keeps it shut.

**Consequences:** The decision costs nothing to hold, because the escape
hatch is already built: `rules/*.ts` is pure, config-parameterised and
SpacetimeDB-free, so relocating enemy AI later is an adapter rather than a
rewrite.
That is the option "thin reducers, pure rules functions" paid for,
and this entry is a decision to keep holding it rather than to spend it.

Recorded rather than resolved:

- **Reason 2 is argued, not measured.**
  No benchmark compares one
  `enemyTick` against N agent connections on this workload; the claim rests
  on the transaction model, not on numbers.
  If enemy population ever makes
  the tick the bottleneck, that is the point to measure rather than to
  assume this entry already settled it.
- **The probe stays on ordinary player identities**, which the deferred
  login server forces anyway — and which is also what makes it a faithful
  probe, since it then exercises exactly the path a browser does.
- **#122's one surviving open question is an instance of this rule:**
  whether probe characters count toward the zone director's `perPlayer`
  population scaling.
  They must not — a probe is a tool, not a resident, so
  it must not make the zone harder for the humans it was sent to observe.
  That needs settling before #97 wires the director in, not after.
- **This entry does not re-litigate where enemy AI lives.**
  `ARCH-004`
  placed it in a scheduled tick and it stays there; what is new is the
  general rule that decides the next such question, and the test to apply
  to it.
