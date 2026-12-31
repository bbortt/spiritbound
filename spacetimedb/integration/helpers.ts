// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * RUN THIS SUITE AGAINST A FRESHLY PUBLISHED DATABASE.
 * The suite is not idempotent across runs against the same database: each run
 * leaves live enemies behind (a full run ends with tens of them alive in zone
 * 1), and on a second run against that database those strays attack the new
 * test characters and fail assertions in *other* test files.
 * Observed: `basicAttack.integration.test.ts`'s "hits the character it is
 * holding and not the one beside them" failed with the bystander taking more
 * damage than the held target, purely because leftover enemies were hitting the
 * bystander — and the same suite passed completely on a freshly published
 * database.
 * So a failure in a test file you did not touch is the first symptom of enemy
 * accumulation, not a regression in your own change: re-publish and re-run
 * before believing it.
 * Making the suite clean up after itself is deliberately out of scope here.
 */

/**
 * spacetimedb/integration/helpers.ts — test-setup helpers shared by the
 * integration suite. Each helper is a black-box sequence of real reducer
 * calls + SQL reads against a live instance, the same as any other client.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  mintIdentity,
  callReducer,
  sqlRows,
  type TestIdentity,
} from './client';
import config from '../../content/config.json';

/**
 * The level farm-spawned enemies are given. `spawn_enemy` requires an explicit
 * `level` — it is a real reducer argument, not an optional one — and the value
 * matters: XP reward and drop eligibility are both computed from the ENEMY's
 * level (see rules/leveling.ts and rules/drops.ts), so farming with an
 * arbitrary level would silently change what these helpers can produce.
 * Matching the zone-1 seed level (index.ts#ZONE_1_ENEMY_LEVEL) keeps a farmed
 * kill equivalent to killing a naturally seeded enemy.
 */
export const FARM_ENEMY_LEVEL = 2;

/**
 * The highest enemy level any farm here spawns, plus the headroom the module's
 * own drop roll adds on top of it (`DROP_LEVEL_HEADROOM` in index.ts): a card
 * whose `minLevel` sits above this can never drop from these farms at all.
 * Mirrored as a constant rather than imported, the way the client mirrors the
 * server's own rules — an integration suite is a black-box client.
 */
export const FARM_DROP_MAX_LEVEL = FARM_ENEMY_LEVEL + 2;

/**
 * Bare swings a farmed enemy is given before the helper moves on. Swings cost
 * no MP, so unlike card casts they cannot run the pool dry mid-farm; the budget
 * only has to outlast a 100 HP enemy at the starter dagger's damage.
 */
export const SWINGS_PER_KILL = 15;

/**
 * `seedCards` assigns `cardDefId = index + 1` over content/cards.json, stable
 * and 1-based (see spacetimedb/src/index.ts#_doSeedCards) — reading the same
 * file here maps a dropped card's def id back to its rarity without needing
 * to filter on the `rarity` enum column in SQL (SpacetimeDB's SQL enum-literal
 * syntax could not be worked out from the CLI's own error messages; reading
 * the source-of-truth content file directly sidesteps it entirely).
 */
const CARDS_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../content/cards.json',
);
const CARD_RARITY_BY_DEF_ID: Record<number, string> = (() => {
  const cards = JSON.parse(readFileSync(CARDS_PATH, 'utf-8')) as {
    rarity: string;
  }[];
  return Object.fromEntries(cards.map((c, i) => [i + 1, c.rarity]));
})();

/** Same scheme again: `card_def_id` → the definition's `minLevel`. */
const CARD_MIN_LEVEL_BY_DEF_ID: Record<number, number> = (() => {
  const cards = JSON.parse(readFileSync(CARDS_PATH, 'utf-8')) as {
    minLevel: number;
  }[];
  return Object.fromEntries(cards.map((c, i) => [i + 1, c.minLevel]));
})();

/**
 * Whether a card of this rarity can drop at all from the enemies these farms
 * spawn. `pickLevelAndRarityGated` falls back to the whole eligible pool when
 * a tier is empty at that level, so an ineligible tier does not shorten the
 * odds, it removes them: reporting a 1-in-N event for a roll that cannot happen
 * would send the reader re-running instead of at the content (issue #153).
 */
function cardTierIsEligible(rarity: string): boolean {
  return Object.entries(CARD_RARITY_BY_DEF_ID).some(
    ([defId, tier]) =>
      tier === rarity &&
      (CARD_MIN_LEVEL_BY_DEF_ID[Number(defId)] ?? Infinity) <=
        FARM_DROP_MAX_LEVEL,
  );
}

/** The same question for one named card — `cardDefIdOfSlug` has already
 * thrown for a slug no shipped card carries. */
function cardSlugIsEligible(slug: string): boolean {
  const defId = CARD_DEF_ID_BY_SLUG[slug];
  if (!defId) return false;
  return (CARD_MIN_LEVEL_BY_DEF_ID[defId] ?? Infinity) <= FARM_DROP_MAX_LEVEL;
}

/** Same stable id scheme, keyed the other way round: slug → `card_def_id`. */
const CARD_DEF_ID_BY_SLUG: Record<string, number> = (() => {
  const cards = JSON.parse(readFileSync(CARDS_PATH, 'utf-8')) as {
    slug: string;
  }[];
  return Object.fromEntries(cards.map((c, i) => [c.slug, i + 1]));
})();

/** The `card_def_id` `seedCards` gives the card with this slug. */
export function cardDefIdOfSlug(slug: string): number {
  const cardDefId = CARD_DEF_ID_BY_SLUG[slug];
  if (!cardDefId)
    throw new Error(`cardDefIdOfSlug: no shipped card with slug "${slug}"`);
  return cardDefId;
}

/**
 * (480, 432) is the vertical-slice's tutorial start position — deliberately
 * inside a seeded enemy's AGGRO_RANGE (see docs/BALANCE.md). A character left
 * there gets attacked within a tick or two. Every test character must move
 * away immediately after start_life, to a position unique enough that this
 * test (and every other concurrently-running one) can always find its own
 * character/enemies/drops by position instead of decoding the wire Identity
 * encoding.
 */
// Base offset must differ across separate `vitest run` processes, not just
// within one run — a fixed counter starting at 0 every process start would
// hand out the exact same coordinates a previous (e.g. failed, or killed
// mid-farm) run already used, landing a fresh character on top of that run's
// still-alive, now-hostile leftover farming enemies.
let sector = Math.floor(Date.now() / 10) % 1_000_000;
function nextSector(): { x: number; y: number } {
  // Spread sectors far apart (1000px) and far from the seeded zone-1 enemies
  // (which sit within the first few thousand px of the map origin).
  sector += 1;
  return { x: 1_000_000 + sector * 1000, y: 1_000_000 + sector * 1000 };
}

/**
 * SpacetimeDB's SQL endpoint rejects `ORDER BY ... LIMIT` together
 * ("Unsupported"), so every "give me the newest matching row" lookup here
 * fetches the plain WHERE-filtered set and picks the max id client-side
 * instead.
 */
export function latestBy<T extends Record<string, any>>(
  rows: T[],
  idField: string,
): T | undefined {
  return rows.reduce<T | undefined>(
    (best, row) => (!best || row[idField] > best[idField] ? row : best),
    undefined,
  );
}

export interface TestCharacter extends TestIdentity {
  characterId: number;
  x: number;
  y: number;
}

/**
 * Mint a fresh identity, start a life, and move immediately to a private,
 * uniquely-positioned sector. Asserts the character survived the move (fails
 * loudly, rather than silently continuing, if the tutorial-hazard window
 * ever does land a hit before the move takes effect).
 */
export async function createTestCharacter(
  spiritName = 'IntegrationTestSpirit',
): Promise<TestCharacter> {
  const identity = await mintIdentity();
  await callReducer(identity.token, 'start_life', { spiritName });

  const { x, y } = nextSector();
  await callReducer(identity.token, 'move', { x, y });

  const [char] = await sqlRows(
    identity.token,
    `SELECT character_id, alive, current_hp FROM character WHERE pos_x = ${x} AND pos_y = ${y}`,
  );
  if (!char)
    throw new Error('createTestCharacter: character not found after move');
  if (!char.alive || char.current_hp <= 0) {
    throw new Error(
      `createTestCharacter: character died before setup completed (hp=${char.current_hp}) — ` +
        'likely damaged during the brief tutorial-spawn window before move() landed',
    );
  }

  return { ...identity, characterId: char.character_id, x, y };
}

/**
 * The closing verdict every bounded farm's give-up message ends with: how
 * unlikely the outcome was at the shipped roll, so a reader can tell a bad run
 * from a regression without doing the arithmetic (issue #153).
 *
 * `perKill` is the chance of the loosest thing that farm waits for — an item
 * drop of any kind, a card of any kind — which makes the number a *floor* on
 * how unlucky the run was: the farm wanted something narrower still, so the
 * true odds were longer. A claim of "just luck" without that number is what
 * sends the next reader to a diff that is fine.
 */
export function luckVerdict(
  what: string,
  kills: number,
  perKill: number,
  wastedRounds = 0,
): string {
  if (perKill <= 0)
    return (
      `the shipped roll cannot produce ${what} at all, so this is configuration ` +
      'rather than luck'
    );
  if (kills === 0)
    return (
      'no kill ever landed, so nothing rolled — the swing budget rather than ' +
      'the drop roll is what to look at'
    );

  // A budget spent mostly on rounds that never reached the drop roll is not a
  // roll story: pricing the roll from the handful of kills left would hand the
  // reader odds that read as bad luck when the budget is what ran out.
  if (wastedRounds > kills)
    return (
      `only ${kills} of ${kills + wastedRounds} rounds ended in a kill, so ` +
      `${wastedRounds} never reached the drop roll — the swing budget (or a ` +
      'spawn that produced no enemy) rather than the drop roll is what to look at'
    );

  const pNone = Math.pow(1 - perKill, kills);
  const oddsN = pNone > 0 ? Math.max(1, Math.round(1 / pNone)) : Infinity;
  const odds = Number.isFinite(oddsN)
    ? oddsN.toLocaleString('en-US')
    : 'more than 9 quadrillion';
  const pct = Number((perKill * 100).toPrecision(2));
  const killNoun = kills === 1 ? 'kill' : 'kills';

  // A budget this small cannot get there: saying "treat it as luck" about an
  // outcome the roll delivers almost every time would be the same misdiagnosis
  // in the other direction.
  if (oddsN <= 1)
    return (
      `zero ${what} over ${kills} ${killNoun} is what the shipped ${pct}% roll ` +
      `does just about every time — ${kills} ${killNoun} at ${pct}% barely dents ` +
      'it, so the budget is what is short, not luck and not the diff'
    );

  // The success percentage only earns its place while it is not rounding to
  // 100: printing "100%" beside odds of 1-in-652,530 would contradict the
  // sentence it sits in.
  const budget =
    oddsN < 1000
      ? `, and this budget gave it a ${Number(((1 - pNone) * 100).toPrecision(3))}% chance`
      : '';

  return (
    `zero ${what} over ${kills} ${killNoun} is a 1-in-${odds} event at the ` +
    `shipped ${pct}% roll${budget} — treat a first failure as luck rather than ` +
    'a regression: re-publish to a fresh database and re-run before reading a ' +
    'red run as broken code. Only a repeat after that points at the roll itself'
  );
}

/**
 * A character's marks — the per-life currency column (u64, read over SQL as
 * whatever numeric form SpacetimeDB chose, hence Number()).
 */
export async function characterMarks(char: TestCharacter): Promise<number> {
  const [row] = await sqlRows(
    char.token,
    `SELECT marks FROM character WHERE character_id = ${char.characterId}`,
  );
  if (!row) throw new Error(`characterMarks: no character ${char.characterId}`);
  return Number(row.marks);
}

/**
 * Spawn one farm enemy on the character's own tile and swing it dead — the
 * smallest unit of "a kill that really happened", for tests that need the
 * kill's rewards (XP, marks) rather than a particular drop. Same spawn level
 * and swing budget as farmItemDrop above, for the same reasons.
 */
export async function killOneEnemy(char: TestCharacter): Promise<number> {
  await callReducer(char.token, 'spawn_enemy', {
    zoneId: 1,
    x: char.x,
    y: char.y,
    level: FARM_ENEMY_LEVEL,
  });
  const enemy = latestBy(
    await sqlRows(
      char.token,
      `SELECT enemy_id FROM enemy WHERE pos_x = ${char.x} AND pos_y = ${char.y} AND alive = true`,
    ),
    'enemy_id',
  );
  if (!enemy) throw new Error('killOneEnemy: spawn produced no enemy');

  for (let hit = 0; hit < SWINGS_PER_KILL; hit++) {
    await callReducer(char.token, 'damage_enemy', {
      handSlot: -1,
      enemyIds: [enemy.enemy_id],
    });
    const [check] = await sqlRows(
      char.token,
      `SELECT alive FROM enemy WHERE enemy_id = ${enemy.enemy_id}`,
    );
    if (!check || !check.alive) return enemy.enemy_id;
  }
  throw new Error('killOneEnemy: enemy survived the whole swing budget');
}

/** A character's current level, read straight off the row. */
export async function characterLevel(char: TestCharacter): Promise<number> {
  const [row] = await sqlRows(
    char.token,
    `SELECT level FROM character WHERE character_id = ${char.characterId}`,
  );
  if (!row) throw new Error(`characterLevel: no character ${char.characterId}`);
  return row.level as number;
}

/**
 * Walk a character up to exactly `target` level using the `grant_xp` reducer,
 * reading the level back between grants instead of duplicating the XP curve
 * here. Coarse steps do the distance and fine steps close the last level, so
 * the walk lands ON the target rather than sailing past it — which matters
 * wherever "one below the threshold" is half of what a test asserts.
 */
export async function raiseToLevel(
  char: TestCharacter,
  target: number,
): Promise<void> {
  const COARSE = 500;
  const FINE = 50;
  for (let step = 0; step < 200; step++) {
    const level = await characterLevel(char);
    if (level >= target) return;
    await callReducer(char.token, 'grant_xp', {
      characterId: char.characterId,
      amount: level < target - 1 ? COARSE : FINE,
    });
  }
  throw new Error(`raiseToLevel: character never reached level ${target}`);
}

/** The card_instance_id of a character's single equipped active-slot card. */
export async function findEquippedCardInstanceId(
  token: string,
  characterId: number,
): Promise<number> {
  const [row] = await sqlRows(
    token,
    `SELECT card_instance_id FROM equipped_card WHERE character_id = ${characterId}`,
  );
  if (!row)
    throw new Error(`no equipped card found for character ${characterId}`);
  return row.card_instance_id;
}

/**
 * Hand a test character a specific ground item drop on its own tile, without
 * rolling for it.
 *
 * `spawn_item_drop` writes the same `itemDrop` row the death roll writes, so
 * everything downstream of it — proximity pickup, bag room, the despawn clock,
 * the instance that pickup creates — is still the real path. Only the wait is
 * gone: a suite that needs *one particular* item (say, one whose `minLevel`
 * the character has not reached yet) can spend its whole budget rolling for it
 * and hand the caller nothing, and a red run then reports how the dice fell
 * rather than anything about the change under review (issue #153).
 *
 * The drop is read back rather than assumed, so a database published from a
 * module that predates the reducer fails here with the reason named, instead
 * of three assertions later as a missing instance.
 */
export async function grantItemDrop(
  char: TestCharacter,
  slug: string,
): Promise<{ itemDropId: number; itemDefId: number }> {
  // The slug goes into the SQL below, so a slug that is not a content slug is
  // rejected as an argument rather than surfacing as a parse error that reads
  // like a content mismatch.
  if (!/^[a-z0-9_-]+$/.test(slug))
    throw new Error(
      `grantItemDrop: "${slug}" is not a content slug (lowercase a-z, 0-9, -, _)`,
    );

  const [def] = await sqlRows(
    char.token,
    `SELECT item_def_id FROM item_definition WHERE slug = '${slug}'`,
  );
  if (!def)
    throw new Error(
      `grantItemDrop: no item definition with slug "${slug}" — content and ` +
        'the seeded item_definition table disagree',
    );

  try {
    await callReducer(char.token, 'spawn_item_drop', {
      characterId: char.characterId,
      itemDefId: def.item_def_id,
    });
  } catch (err) {
    throw new Error(
      `grantItemDrop: spawn_item_drop refused for "${slug}" (${(err as Error).message}) — ` +
        'if the reducer is unknown, this database was published from an older ' +
        'module; re-publish it (pnpm spacetime:publish:local) before reading ' +
        'the failure as anything else',
    );
  }

  // The character's position comes back from the server rather than from the
  // coordinates it was created with: the reducer drops the item where the
  // character *is*, so a helper called after a move would otherwise query an
  // empty tile and report a drop that exists. The read is filtered by the
  // definition as well as the tile, so another drop landing on the same tile
  // between the call and the read cannot be mistaken for a failure.
  const [me] = await sqlRows(
    char.token,
    `SELECT pos_x, pos_y FROM character WHERE character_id = ${char.characterId}`,
  );
  const x = me ? Number(me.pos_x) : char.x;
  const y = me ? Number(me.pos_y) : char.y;

  const drop = latestBy(
    await sqlRows(
      char.token,
      `SELECT item_drop_id FROM item_drop WHERE item_def_id = ${def.item_def_id} AND pos_x = ${x} AND pos_y = ${y}`,
    ),
    'item_drop_id',
  );
  if (!drop)
    throw new Error(
      `grantItemDrop: spawn_item_drop accepted "${slug}" but no drop of it is ` +
        `on (${x}, ${y}) — the reducer and the read-back disagree`,
    );

  return { itemDropId: drop.item_drop_id, itemDefId: def.item_def_id };
}

/**
 * Kill enemies spawned at the character's own position, using the character's
 * already-equipped card (cast from hand slot 0, ember-strike, granted on first
 * life — see startLife in index.ts) to one-or-few-shot each one, until at
 * least one item drop appears at that position. Item drops are a probabilistic
 * ITEM_DROP_CHANCE (20%) roll per kill (see rules/drops.ts), so this is the
 * black-box way to exercise *the roll itself* — a suite that only needs a
 * particular item in hand should use `grantItemDrop` above instead of waiting
 * on the dice (issue #153). Capped at maxKills so a regression in the drop roll
 * fails the test instead of hanging forever, and the give-up message below
 * reports what the budget actually saw.
 */
export async function farmItemDrop(
  char: TestCharacter,
  maxKills = 60,
): Promise<{ itemDropId: number; itemDefId: number }> {
  // Counted for the give-up message: a red run has to say what it saw, not
  // only that it stopped looking (issue #153). There is no "drops seen" counter
  // here — the loop returns on the first drop it sees, so a give-up means the
  // tile never held one, and the message says exactly that. The three counters
  // partition the budget: kills + unkilled + noEnemy === maxKills.
  let kills = 0;
  let unkilled = 0;
  let noEnemy = 0;

  for (let i = 0; i < maxKills; i++) {
    await callReducer(char.token, 'spawn_enemy', {
      zoneId: 1,
      x: char.x,
      y: char.y,
      level: FARM_ENEMY_LEVEL,
    });
    const enemy = latestBy(
      await sqlRows(
        char.token,
        `SELECT enemy_id, current_hp FROM enemy WHERE pos_x = ${char.x} AND pos_y = ${char.y} AND alive = true`,
      ),
      'enemy_id',
    );
    if (!enemy) {
      noEnemy++;
      continue;
    }

    // Bare swings (slot -1) cost no MP, so farming never runs the pool dry.
    // The starter weapon's swing does less than a card cast, so the loop gets
    // a generous cap.
    let killed = false;
    for (let hit = 0; hit < SWINGS_PER_KILL; hit++) {
      await callReducer(char.token, 'damage_enemy', {
        handSlot: -1,
        enemyIds: [enemy.enemy_id],
      });
      const [check] = await sqlRows(
        char.token,
        `SELECT alive FROM enemy WHERE enemy_id = ${enemy.enemy_id}`,
      );
      if (!check || !check.alive) {
        killed = true;
        break;
      }
    }
    // A survivor wasted the round without ever reaching the drop roll — counted
    // separately below so the give-up message can name the swing budget as the
    // cause instead of the drop roll.
    if (!killed) {
      unkilled++;
      continue;
    }
    kills++;

    const drop = latestBy(
      await sqlRows(
        char.token,
        `SELECT item_drop_id, item_def_id FROM item_drop WHERE pos_x = ${char.x} AND pos_y = ${char.y}`,
      ),
      'item_drop_id',
    );
    if (drop)
      return { itemDropId: drop.item_drop_id, itemDefId: drop.item_def_id };
  }
  throw new Error(
    `farmItemDrop: gave up after ${maxKills} rounds — ${kills} of them ended ` +
      `in a kill, ${unkilled} left the enemy alive, ${noEnemy} found no enemy. ` +
      luckVerdict(
        'item drops',
        kills,
        config.dropRates.gear.baseChance,
        unkilled + noEnemy,
      ) +
      `. If it repeats, check content/config.json ` +
      `dropRates.gear.baseChance and that seedItems ran`,
  );
}

/**
 * Like farmItemDrop, but for card drops, retrying until one of the given
 * rarity appears (common is weighted 60% of successful rolls — see
 * rules/drops.ts#RARITY_DROP_WEIGHTS — so this resolves quickly in practice).
 * Picks the card up and returns its new card_instance_id.
 */
export async function farmCardOfRarity(
  char: TestCharacter,
  rarity: string,
  maxKills = 80,
): Promise<number> {
  // Counted for the give-up message: "no drop" and "drops, none of them the
  // tier I asked for" are different answers, and only the second one points at
  // the rarity weights (issue #153). The three counters partition the budget:
  // kills + unkilled + noEnemy === maxKills.
  let kills = 0;
  let unkilled = 0;
  let noEnemy = 0;
  const seenDropIds = new Set<string | number>();
  const matchedDropIds = new Set<string | number>();

  // Drops already lying on this tile when the farm started belong to whoever
  // left them there; counted as sightings they would describe another roll and
  // point the reader at the rarity weights for somebody else's run.
  const preexisting = new Set(
    (
      await sqlRows(
        char.token,
        `SELECT drop_id FROM card_drop WHERE pos_x = ${char.x} AND pos_y = ${char.y}`,
      )
    ).map((row) => row.drop_id),
  );

  for (let i = 0; i < maxKills; i++) {
    await callReducer(char.token, 'spawn_enemy', {
      zoneId: 1,
      x: char.x,
      y: char.y,
      level: FARM_ENEMY_LEVEL,
    });
    const enemy = latestBy(
      await sqlRows(
        char.token,
        `SELECT enemy_id FROM enemy WHERE pos_x = ${char.x} AND pos_y = ${char.y} AND alive = true`,
      ),
      'enemy_id',
    );
    if (!enemy) {
      noEnemy++;
      continue;
    }

    let killed = false;
    for (let hit = 0; hit < SWINGS_PER_KILL; hit++) {
      await callReducer(char.token, 'damage_enemy', {
        handSlot: -1,
        enemyIds: [enemy.enemy_id],
      });
      const [check] = await sqlRows(
        char.token,
        `SELECT alive FROM enemy WHERE enemy_id = ${enemy.enemy_id}`,
      );
      if (!check || !check.alive) {
        killed = true;
        break;
      }
    }
    if (!killed) {
      unkilled++;
      continue;
    }
    kills++;

    const drops = await sqlRows(
      char.token,
      `SELECT drop_id, card_def_id FROM card_drop WHERE pos_x = ${char.x} AND pos_y = ${char.y}`,
    );
    for (const candidate of drops) {
      if (preexisting.has(candidate.drop_id)) continue;
      seenDropIds.add(candidate.drop_id);
      if (CARD_RARITY_BY_DEF_ID[candidate.card_def_id] === rarity)
        matchedDropIds.add(candidate.drop_id);
    }
    // Every drop on the tile is inspected, not just the newest: the wrong-tier
    // ones are left on the ground by design, so they would otherwise hide a
    // drop of the tier this call is waiting for. The one taken is the newest of
    // those matches — an older one may be close to its 60-second despawn, and a
    // pickup the cleanup beat to the punch would fail the whole farm.
    const matches = drops.filter(
      (candidate) => CARD_RARITY_BY_DEF_ID[candidate.card_def_id] === rarity,
    );
    const drop = latestBy(matches, 'drop_id');
    if (!drop) continue; // wrong tier (or none yet), leave it, try again

    await callReducer(char.token, 'pickup_card', { dropId: drop.drop_id });
    const inst = latestBy(
      await sqlRows(
        char.token,
        `SELECT card_instance_id FROM card_instance WHERE card_def_id = ${drop.card_def_id}`,
      ),
      'card_instance_id',
    );
    if (inst) return inst.card_instance_id;
  }
  const rarityWeight =
    (config.dropRates.cards.rarityWeights as Record<string, number>)[rarity] ??
    0;
  // Three answers, not one: drops that were produced but never became an
  // instance, a tier the farm's enemies cannot roll at all, and a run that
  // simply lost to the odds. Reporting the third when the first happened would
  // be the same misdiagnosis as blaming the level curve (issue #153).
  const verdict =
    matchedDropIds.size > 0
      ? `the roll produced ${matchedDropIds.size} ${rarity} drop(s) but no ` +
        `card_instance came back from picking them up — the pickup or the ` +
        `instance write, not the roll`
      : cardTierIsEligible(rarity)
        ? luckVerdict(
            `${rarity} cards`,
            kills,
            config.dropRates.cards.baseChance * rarityWeight,
            unkilled + noEnemy,
          ) +
          ' (priced from the configured weight alone: a tier that is empty at this ' +
          'level falls back to the whole pool, which only shortens these odds)'
        : `no ${rarity} card has minLevel ≤ ${FARM_DROP_MAX_LEVEL}, so the enemies ` +
          `this farm spawns can never drop one — configuration, not luck`;

  throw new Error(
    `farmCardOfRarity: gave up after ${maxKills} rounds — ${kills} of them ` +
      `ended in a kill, ${unkilled} left the enemy alive, ${noEnemy} found no ` +
      `enemy; ${seenDropIds.size} card drops appeared and ` +
      `${matchedDropIds.size} of them were ${rarity}. ` +
      `${verdict}. If it repeats, check content/config.json ` +
      `dropRates.cards.rarityWeights and that seedCards ran`,
  );
}

/**
 * Where this farm kills, relative to the character's own sector — off the
 * 1000px sector diagonal `nextSector` walks, and far enough from it that the
 * enemies left standing here cannot aggro a later test's character.
 *
 * `damageEnemy` checks the zone, not the distance, so the kill happens from
 * across the map and nothing the farm spawns can hit back. Each round steps
 * one stride further along x so a respawn cannot pile up on the coordinate
 * the character walks onto to pick the drop up.
 */
const FARM_OFFSET_X_PX = 2500;
const FARM_OFFSET_Y_PX = -70_000;
const FARM_STRIDE_PX = 250;

/**
 * Like farmCardOfRarity, but for one named card rather than a whole tier:
 * spawn and bare-swing enemies away from the character until one of them
 * drops that card's `card_def_id`, walk over, pick it up, and return the new
 * `card_instance_id`.
 *
 * The roll has to both fire and land on that one card, so this needs a
 * materially bigger retry budget than a rarity-wide farm — bounded all the
 * same, so a regression in the drop path fails the test instead of hanging.
 * The walk to the drop is the only point the character is near anything: the
 * coordinate is fresh every round, and liveness is checked on the way back so
 * a respawn out-damaging the character fails here rather than three
 * assertions later as a missing row.
 */
export async function farmCardOfSlug(
  char: TestCharacter,
  slug: string,
  maxRounds = 150,
): Promise<number> {
  const wanted = cardDefIdOfSlug(slug);

  // Counted for the give-up message, for the same reason as the rarity farm
  // above: a run that saw drops but never this card is a different answer from
  // one that saw no drops at all (issue #153). The three counters partition
  // the budget: kills + unkilled + noEnemy === maxRounds.
  let kills = 0;
  let unkilled = 0;
  let noEnemy = 0;
  const seenDropIds = new Set<string | number>();
  const matchedDropIds = new Set<string | number>();

  for (let round = 0; round < maxRounds; round++) {
    const x = char.x + FARM_OFFSET_X_PX + round * FARM_STRIDE_PX;
    const y = char.y + FARM_OFFSET_Y_PX;

    await callReducer(char.token, 'spawn_enemy', {
      zoneId: 1,
      x,
      y,
      level: FARM_ENEMY_LEVEL,
    });
    const enemy = latestBy(
      await sqlRows(
        char.token,
        `SELECT enemy_id FROM enemy WHERE pos_x = ${x} AND pos_y = ${y} AND alive = true`,
      ),
      'enemy_id',
    );
    if (!enemy) {
      noEnemy++;
      continue;
    }

    let killed = false;
    for (let hit = 0; hit < SWINGS_PER_KILL; hit++) {
      await callReducer(char.token, 'damage_enemy', {
        handSlot: -1,
        enemyIds: [enemy.enemy_id],
      });
      const [check] = await sqlRows(
        char.token,
        `SELECT alive FROM enemy WHERE enemy_id = ${enemy.enemy_id}`,
      );
      if (!check || !check.alive) {
        killed = true;
        break;
      }
    }
    // Only a kill rolls for a drop, so a survivor wastes the round rather
    // than the drop roll.
    if (!killed) {
      unkilled++;
      continue;
    }
    kills++;

    const drops = await sqlRows(
      char.token,
      `SELECT drop_id, card_def_id FROM card_drop WHERE pos_x = ${x} AND pos_y = ${y}`,
    );
    for (const candidate of drops) seenDropIds.add(candidate.drop_id);
    const wantedDrop = drops.find((drop) => drop.card_def_id === wanted);
    // Counted for the give-up below: never seeing this card and seeing it but
    // not picking it up are different answers.
    if (wantedDrop) matchedDropIds.add(wantedDrop.drop_id);
    if (!wantedDrop) continue;

    // Pickup is range-checked, so close the distance the kill did not need,
    // take it, and step back out of the respawn's range.
    await callReducer(char.token, 'move', { x, y });
    await callReducer(char.token, 'pickup_card', {
      dropId: wantedDrop.drop_id,
    });
    await callReducer(char.token, 'move', { x: char.x, y: char.y });

    const [alive] = await sqlRows(
      char.token,
      `SELECT alive FROM character WHERE character_id = ${char.characterId}`,
    );
    if (!alive?.alive)
      throw new Error(
        `farmCardOfSlug: the character died collecting ${slug} — a respawn ` +
          'at the pickup coordinate out-damaged its maxHp',
      );

    // Scoped to this identity: a pickup that silently failed must not be
    // answered with an instance another test character already owns, whose
    // ownership error would then read like a bug in whatever the test is
    // actually about.
    const inst = latestBy(
      await sqlRows(
        char.token,
        `SELECT card_instance_id FROM card_instance WHERE card_def_id = ${wanted} AND owner_identity = 0x${char.identity}`,
      ),
      'card_instance_id',
    );
    if (inst) return inst.card_instance_id;
  }
  // A farm that never saw a card and a farm that saw cards but never this one
  // are different answers, and only the first can be priced from the roll alone.
  const verdict = !cardSlugIsEligible(slug)
    ? `${slug} has a minLevel above ${FARM_DROP_MAX_LEVEL}, so the enemies ` +
      `this farm spawns can never drop it — configuration, not luck`
    : matchedDropIds.size > 0
      ? `the roll produced ${matchedDropIds.size} drop(s) of ${slug} but no ` +
        `card_instance came back from picking them up — the pickup or the ` +
        `instance write, not the roll`
      : seenDropIds.size === 0
        ? luckVerdict(
            'card drops',
            kills,
            config.dropRates.cards.baseChance,
            unkilled + noEnemy,
          )
        : `the drop roll fired ${seenDropIds.size} times and never landed on ` +
          `${slug} — a run of the card pool's weighting rather than a stalled ` +
          `roll, so re-run once before reading it as a regression`;

  throw new Error(
    `farmCardOfSlug: gave up after ${maxRounds} rounds — ${kills} of them ` +
      `ended in a kill, ${unkilled} left the enemy alive, ${noEnemy} found no ` +
      `enemy; ${seenDropIds.size} card drops appeared and ` +
      `${matchedDropIds.size} of them were ${slug}. ` +
      `${verdict}. If it repeats, check content/config.json ` +
      `dropRates.cards and that seedCards ran`,
  );
}
