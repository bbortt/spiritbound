# Spiritbound — Project Orientation

**A 2D/2.5D permadeath MMO RPG where cards define your abilities, spirits guard your soul, and death is (almost) permanent.**

## Design & Pillars

Read `docs/GAME_DESIGN.md` first.
The core pillars:

1. Cards are your soul, gear is your body.
2. Preparation over reaction (spirits as bonfires).
3. PvE-first (no open PvP).
4. Every drop has value (gear loss = permanent economy sink).
5. A game for friends (grouping is rewarded, never required).
6. Skill first, grind second: check every feature that rewards repetition against
   the questions in that section of `GAME_DESIGN.md`.

## Claim an Issue First

Several agents work on this repository at the same time.
Before changing anything, claim the task on GitHub, so no two agents do the same work.
Questions and read-only analysis need no issue.

1. **Search** the open issues and pull requests for the task (`gh issue list --search "<topic>"`, `gh pr list`).
2. **No issue exists:** create one, with a `priority:` label.
3. **It is already labelled `status: in progress`:** do not start.
   Tell the user who holds it, unless the claim is your own.
4. **It is free:** claim it before the first edit.

   ```sh
   gh issue edit <number> --add-assignee @me --add-label "status: in progress"
   gh issue comment <number> --body "In progress on branch <branch>"
   ```

   Agents often share one GitHub account, so the assignee alone does not tell them apart; the branch in the comment does.
   Read the comments again after claiming: if two claims crossed, the earlier one keeps the issue.

5. **Finish:** write `Closes #<number>` in the pull request.
   If you stop without finishing, remove the label and the assignee, and comment what is left.

## Requirements & Traceability (clew)

This project uses **[clew](.clewrc.json)** for spec-to-code traceability on
all TypeScript code (server, client, content pipeline — see
`004-technology-contract.md`).
This is not optional tooling: it is how
requirements are recorded and how code proves it satisfies them.

- **Load `.claude/.ai-project-context/` in numerical order (000→006) before
  any task** — `000` is the agent bootstrap contract, `001` the charter,
  `002`/`004`/`005` the architecture/technology/testing contracts, `003`/`006`
  developer guidelines and spec conventions.
  These govern _how_ you work;
  they carry binding authority per `000`'s priority model.
- **`docs/spec/`** is the requirements corpus: `stories/` (the increments of
  work) and `specs/` (STK/SYS/SW/ARCH/NF/CON — the atomic, checkable
  requirements a story realizes), laid out per `.clewrc.json`.
  This is the
  source of truth for _what the system must do_, alongside the narrative
  design docs below.
- **Every new feature or behavior change**: draft the story/specs
  (`clew-draft`), ground them against existing code and specs
  (`clew-context`), get them approved and finalized (`clew-promote`), then
  implement with the spec set `active` and the code **and its test**
  **anchored** to it (`clew-implement` / `clew-anchor`).
  Writing that test —
  unit, integration, or both, per `005-testing-contract.md` §0 — is part of
  the task by default, not something to wait to be asked for; the same
  section also says what _not_ to bother testing, so this never becomes
  padding for its own sake.
  Run `clew-review` on the changed specs before calling the
  work done.
  Never write game-affecting code without a spec it anchors to.
- Check `clew status` / `clew coverage` / `clew check` when in doubt about
  what's covered.

## Key Documents

- **`README.md`** — the introduction for players.
  Keep it free of development details; those go in **`DEVELOPMENT.md`** (setup, commands, project layout).
- **`docs/GAME_DESIGN.md`** — complete design: mechanics, progression, death, social, economy, tech stack.
- **`docs/LORE.md`** — canonical world: tone, cosmology, conspiracy, enemy types, story hooks.
- **`docs/DATA_MODEL.puml`** — SpacetimeDB schema (PlantUML).
  Tables, enums, relationships, all rules live in plain TS functions.
- **`docs/ARCHITECTURE.md`** — ADR-style log of system-structure decisions (where logic lives, how systems communicate). `docs/spec/architecture.md` is the current-state narrative clew's ARCH/CON specs check against.
- **`docs/COLOURS.md`** — the colours of everything before the game: landing page, sign-in, favicon.
- **`docs/BALANCE.md`** — shared numeric reference for `ability-balancer` / `item-balancer` (XP curves, combat constants, drop rates).

## Skills (Claude Code context owners)

Each skill owns a design domain and is referenced by its `SKILL.md`:

- **`architect`** — system structure, SpacetimeDB reducers/tables, server authority, login seam, subscriptions.
- **`lore-keeper`** — world canon, story, NPC flavor, naming consistency.
- **`ability-balancer`** — card/ability numbers, scaling, rarity, anti-power-creep.
- **`item-balancer`** — gear stats, weapons, consumables, drop rates, gear/card cross-seam.

When working on a feature that touches multiple domains, check the relevant skills to stay consistent.
See the shared seam between ability-balancer and item-balancer in their `SKILL.md` files.

## Tech Stack (decided)

- **Client:** TypeScript + Phaser (2D/2.5D oblique, see `ARCH-020`), browser-based, cursor-aimed (PoE-style).
- **Game backend:** SpacetimeDB with TypeScript server modules (beta).
  - Reducers are thin shells; game rules live in plain TS functions in `rules/`.
  - Keep the codebase portable: rules are not SpacetimeDB-specific.
- **Login server:** separate, conventional service.
  Game module trusts verified identity, not credentials.

## Next Steps

The original vertical slice is done: zone 1 with server-authoritative
enemies (aggro/chase/telegraph, and a swing between casts), card drops +
pickup, spirit-gated hand management (collection + spirit panels), a
death/retention loop with a death summary screen, and cursor-aimed combat in
which every occupied hand slot casts its own card and a cast spends its MP —
plus a recited prologue before the first life and a player-facing Jekyll
reference site (`site/`) generated from `content/cards.json`.

1. **Equipment system** — content pipeline, server tables, equip/unequip
   reducers, `effective_stats` (race + gear), gear drops, and the client
   inventory/equip UI are all done (`content/equipment.json`,
   `ItemDefinition`/`ItemInstance`/`EquippedItem`/`ItemDrop`,
   `rules/stats.ts`, `seedItems`, `InventoryPanel`/`CharacterSheet`).
   Combat (`damageEnemy`, enemy casts) runs through `resolveHit` with real
   gear stats instead of client-trusted flat damage. `itemInstance`/
   `equippedItem` are public tables now (client needs to subscribe) with
   no row-level security yet — see `ARCHITECTURE.md`.
   A ward in a passive slot adds its card's `stats` to the same sum (`STR-026`).
   Still needed: a real
   Race table, triggered passives, sets.
2. **XP-from-kills progression loop** — done.
   The reward is computed per kill (`rules/leveling.ts`) from
   `content/config.json`'s `xp.baseMonsterXp` (105) and scaled by the
   player-to-enemy level gap; character XP, account-wide
   `totalXpAllLives`, and level-ups (with HP/MP refill) all work, plus a
   client XP bar, floating "+N XP" text, and level-up VFX.
   Drops are level-gated and rarity-weighted (both cards and items), and
   drop rates were rebalanced down (25%/20%, from 70%/40%) — see
   `BALANCE.md`.
   Drop eligibility is keyed to the enemy's level rather than the killer's,
   and zone mastery zeroes XP at or above a zone's `maxLevel`.
   Still needed: enemy difficulty _tiers_ (HP/damage are still flat at 100/8
   across every enemy — only the level varies, and `rules/enemyScaling.ts`
   is written but no spawn path calls it), and a merge UI to make duplicate
   drops feel useful.
3. **Server balance config** — `content/config.json` holds the
   operator-tunable dials (drop rates and rarity weights, XP tuning, marks
   per kill and bag-row pricing, drop despawn/pickup, enemy AI ranges and
   speeds), validated by `content/validateConfig.ts` at module load; the
   module refuses to start on an invalid file.
   `cards.json`/`equipment.json` remain authored
   content — see `ARCHITECTURE.md` for the split and the two invariants it
   moves out of the compiler's reach.
4. **Spirit rarity ceiling** — spirit level now caps which card rarities
   can be equipped or attuned at all (`rules/death.ts`), separate from the
   attunement slots that decide what survives death.
   See the "two spirit
   gates" note in `GAME_DESIGN.md`.
5. **Marks currency and bag rows** — done.
   Kills pay marks (`rules/currency.ts`, `currency.marksPerKill` = 5)
   only when the kill also paid XP, the total lives on `character.marks`
   and is destroyed with the life that carried it (`CON-041`), and bag rows
   are the only thing marks buy: `decideExpand` (`rules/inventory.ts`)
   prices the next row as `inventory.rowCostMarks` × (rows already bought +
   1), up to `inventory.maxRows`, and `InventoryPanel` greys its own button
   with that same function re-exported through `client/src/bagRows.ts`.
   `GameScene` shows the running total and a floating "+N marks" on the kill.
   Still needed: a second sink.
   A full bag costs 250 marks, or 50 kills, so once a character has bought
   it the economy has nothing left to do — `BALANCE.md` records the per-kill
   rate as the number that has to move when another sink lands.
6. **Basic attacks** — done.
   An enemy in reach swings at its own target every
   `enemies.basicAttackSeconds` (1.2s) while its cast is cooling, through
   the same `resolveHit` pipeline with `damagePerHit` as the power
   (`SW-070`, `enemy.lastBasicAttackAt`).
   The player's right-click is a bare weapon swing — hand slot `-1` — that
   takes its shape and reach from the equipped weapon, and `startLife`
   grants and equips the Worn Dagger on every life (`SW-056`) so a
   zero-damage default is a deliberate unequip rather than the starting state.
   Still needed: the swing's damage is a flat `damagePerHit` for every
   enemy, which is the same missing difficulty-tier problem as the cast.
7. **Weapon reach and per-school affinity** — done.
   Every `main_hand` item declares `physicalAffinity` and `magicAffinity`
   (`SW-069`, `rules/weaponAffinity.ts`), so an equipped weapon passes a
   share of the character's attack stat to a card's school instead of the old
   all-or-nothing school match, and `geometryRange` bends how far the swing
   reaches.
   `CON-045` bounds each affinity to 0.0–1.0 and forbids the off-school side
   exceeding the on-school side; an empty hand passes
   `combat.bareHandedMagicAffinity` (0.15) for magic and 1.0 for physical.
   Still needed: nothing makes a weapon pay for declaring 1.0 for both
   schools, and `geometryWidth` still taxes a weapon's stat budget
   (`CON-013`) for an area only its bare swing uses — both flagged in
   `BALANCE.md`.
8. **The prologue** — done.
   A fresh account is shown the poem before its first life:
   `GameScene` withholds the automatic `startLife` while
   `account_progress.prologue_seen` is false, `PrologueScene` walks the beat
   manifest in `client/src/prologueBeats.ts` across the 29 plates in
   `client/public/prologue/`, and `markPrologueSeen` flips the flag on finish
   or skip alike (`STR-015`, `ARCH-014`).
   The last beat teaches the controls — move, swing, what a red circle is,
   how to take a drop — before the first life rather than after the first
   death.
   Still needed: audio (`client/src/main.ts` runs `noAudio: true`) and the
   open title-card naming line recorded at the end of `docs/PROLOGUE.md`.
9. **Threat ledger and a taunt card** — done.
   Damage an enemy takes accumulates as `damage × threatModifier` in the
   public `enemy_threat` table, an engaged enemy switches target only when a
   challenger beats the held target by 10% (`RETARGET_THREAT_BAND` 1.1,
   `SW-072`) while acquisition stays proximity-based (`CON-047`), and armor
   carries the dial as ordinary stat modifiers (cloth −0.04, plate +0.06 per
   piece over five slots).
   `card_definition.effectKind` gives an active card a second verb: the
   `stand-firm` card taunts, writing its caster `1.2 ×` the highest other
   eligible challenger's damage-earned threat, never below its own standing,
   and deals no damage at all (`STR-020`).
   Still needed: nothing in the client reads `enemy_threat` — the table is
   public for the threat meter that does not exist yet — it owes the same
   row-level security as `item_instance`, and a taunt at an enemy nobody has
   damaged writes zero because the ledger starts with no floor, recorded as
   an unsettled balance question in `GAME_DESIGN.md`.
10. **The dressed player** — done.
    The local player is an animated paper doll wearing its equipped gear
    (`STR-021`, `client/src/playerDoll.ts`), drawn from layers that
    `tools/paperdoll` builds into `client/public/paperdoll/`.
    A new item needs an entry in `tools/paperdoll/layers.json` and a rebuild;
    a unit test fails until it has art.
    Still needed: other players are grey circles (#149), and everyone has the
    same body until character creation exists (#148).
11. **Card effects** — done, first pass.
    Every active card declares a `theme` (`fire`, `earth`, `blade`, `spirit`, `sound`) that decides how its cast looks (`STR-024`, `client/src/castEffects.ts`).
    A hit is shown when the effect reaches the enemy, and a held card can be called off with a click (`STR-025`).
    `/preview.html` on the dev server plays every active card's effect.
    Still needed: individual effects per card (`CARD_EFFECTS` is empty), and other players' casts are invisible (#170).
12. Expand content: more cards/enemies/zones/items now that gear is fully wired.

## Open Questions (for later)

- World zones / level-gating / zone layout.
- Group revive under permadeath.
- Alliance: coalition vs persistent guild.
- Concrete balance numbers (await playtest).

---

When in doubt, **read the docs first**.
The skills, design, lore, and `docs/spec/` requirements corpus are the source of truth — they're written to be read before coding.
