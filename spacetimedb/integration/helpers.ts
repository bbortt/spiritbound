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

/**
 * The level farm-spawned enemies are given. `spawn_enemy` requires an explicit
 * `level` — it is a real reducer argument, not an optional one — and the value
 * matters: XP reward and drop eligibility are both computed from the ENEMY's
 * level (see rules/leveling.ts and rules/drops.ts), so farming with an
 * arbitrary level would silently change what these helpers can produce.
 * Matching the zone-1 seed level (index.ts#ZONE_1_ENEMY_LEVEL) keeps a farmed
 * kill equivalent to killing a naturally seeded enemy.
 */
const FARM_ENEMY_LEVEL = 2;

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
 * Kill enemies spawned at the character's own position, using the character's
 * already-equipped card (cast from hand slot 0, ember-strike, granted on first
 * life — see startLife in index.ts) to one-or-few-shot each one, until at
 * least one item drop appears at that position. Item drops are a probabilistic
 * ITEM_DROP_CHANCE (20%) roll per kill (see rules/drops.ts) — there is no
 * deterministic "grant an item" reducer, so this is the only black-box way to
 * get a real ItemInstance onto a test character. Capped at maxKills so a
 * regression in the drop roll fails the test instead of hanging forever.
 */
export async function farmItemDrop(
  char: TestCharacter,
  maxKills = 60,
): Promise<{ itemDropId: number; itemDefId: number }> {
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
    if (!enemy) continue;

    // Bare swings (slot -1) cost no MP, so farming never runs the pool dry.
    // The starter weapon's swing does less than a card cast, so the loop gets
    // a generous cap.
    for (let hit = 0; hit < SWINGS_PER_KILL; hit++) {
      await callReducer(char.token, 'damage_enemy', {
        handSlot: -1,
        enemyIds: [enemy.enemy_id],
      });
      const [check] = await sqlRows(
        char.token,
        `SELECT alive FROM enemy WHERE enemy_id = ${enemy.enemy_id}`,
      );
      if (!check || !check.alive) break;
    }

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
    `farmItemDrop: no item drop after ${maxKills} kills — check ITEM_DROP_CHANCE / seedItems ran`,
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
    if (!enemy) continue;

    for (let hit = 0; hit < SWINGS_PER_KILL; hit++) {
      await callReducer(char.token, 'damage_enemy', {
        handSlot: -1,
        enemyIds: [enemy.enemy_id],
      });
      const [check] = await sqlRows(
        char.token,
        `SELECT alive FROM enemy WHERE enemy_id = ${enemy.enemy_id}`,
      );
      if (!check || !check.alive) break;
    }

    const drop = latestBy(
      await sqlRows(
        char.token,
        `SELECT drop_id, card_def_id FROM card_drop WHERE pos_x = ${char.x} AND pos_y = ${char.y}`,
      ),
      'drop_id',
    );
    if (!drop) continue;
    if (CARD_RARITY_BY_DEF_ID[drop.card_def_id] !== rarity) continue; // wrong tier, leave it, try again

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
  throw new Error(
    `farmCardOfRarity: no ${rarity} card drop after ${maxKills} kills`,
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
    if (!enemy) continue;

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
    if (!killed) continue;

    const drops = await sqlRows(
      char.token,
      `SELECT drop_id, card_def_id FROM card_drop WHERE pos_x = ${x} AND pos_y = ${y}`,
    );
    const wantedDrop = drops.find((drop) => drop.card_def_id === wanted);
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
  throw new Error(
    `farmCardOfSlug: no ${slug} drop after ${maxRounds} rounds — check ` +
      'drop rates and that seedCards ran',
  );
}
