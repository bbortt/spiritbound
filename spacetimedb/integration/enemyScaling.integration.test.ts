// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * spacetimedb/integration/enemyScaling.integration.test.ts — the stat line an
 * enemy is SPAWNED with, read back over SQL from a live published instance.
 *
 * The scaling arithmetic is pinned by the unit suite over
 * rules/enemyScaling.ts; what only this suite can prove is that the spawn
 * path really calls it, which is the wiring a pure-function test cannot see.
 *
 * Precondition: a SpacetimeDB instance for database "spiritbound" must already
 * be running and published — see death.integration.test.ts's header.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { callReducer, sqlRows, isServerUp } from './client';
import { createTestCharacter, type TestCharacter } from './helpers';
import { verifies, SwTraceables } from '../../src/clew/traceables/clew';
import config from '../../content/config.json';

const ENEMIES = config.enemies;

/**
 * The first tile `_seedZone1Enemies` writes (48px tiles, centre of the tile
 * at 10,8) — the one seeded row this suite can find without scanning.
 */
const SEEDED_X = 504;
const SEEDED_Y = 408;

beforeAll(async () => {
  if (!(await isServerUp()))
    throw new Error(
      'enemy-scaling suite: no SpacetimeDB instance reachable — run ' +
        '`pnpm run db:start` and `pnpm run spacetime:publish:local` first',
    );
}, 30_000);

/**
 * The HP the config archetype base reaches at `level`, at the common
 * rarity every spawn is seeded with. Derived from the operator dials rather
 * than pinned as a number, so a retuned config moves the expectation with
 * the game instead of turning this test into a fight about a constant.
 */
function expectedMaxHp(level: number): number {
  return Math.round(
    ENEMIES.baseHp * level * ENEMIES.rarityMultipliers.common.hp,
  );
}

/**
 * Spawn one enemy at `level` on a tile of its own and read the stat line
 * back. The tile sits well off the diagonal every test character walks on
 * (x === y), so nothing here is ever inside another character's aggro range
 * — a spawned enemy with no target never moves, and this suite leaves its
 * enemies standing for the next run to trip over.
 */
async function spawnAt(
  char: TestCharacter,
  offsetX: number,
  offsetY: number,
  level: number,
): Promise<{
  maxHp: number;
  currentHp: number;
  damagePerHit: number;
  castDamage: number;
}> {
  const x = char.x + offsetX;
  const y = char.y + offsetY;
  await callReducer(char.token, 'spawn_enemy', {
    zoneId: 1,
    x,
    y,
    level,
  });
  const [row] = await sqlRows(
    char.token,
    'SELECT max_hp, current_hp, damage_per_hit, cast_damage FROM enemy ' +
      'WHERE pos_x = ' +
      x +
      ' AND pos_y = ' +
      y,
  );
  if (!row)
    throw new Error(
      'spawnAt: no enemy spawned at (' + x + ', ' + y + ') at level ' + level,
    );
  return {
    maxHp: Number(row.max_hp),
    currentHp: Number(row.current_hp),
    damagePerHit: Number(row.damage_per_hit),
    castDamage: Number(row.cast_damage),
  };
}

verifies(
  SwTraceables.SW_039_COMPUTE_ENEMY_STATS_SCALES_HP_AND_DAMAGE_BY_LEVEL_AND_RARITY_MULTIPLIER,
  () => {
    describe('an enemy spawned into the world', () => {
      it('gets a different HP in a different level band', async () => {
        const char = await createTestCharacter();
        const lowBand = await spawnAt(char, 4000, -4000, 2);
        const highBand = await spawnAt(char, 6000, -4000, 6);

        // The whole point of the wiring: two bands must not be the same fight.
        expect(highBand.maxHp).toBeGreaterThan(lowBand.maxHp);
        expect(lowBand.maxHp).toBe(expectedMaxHp(2));
        expect(highBand.maxHp).toBe(expectedMaxHp(6));

        // A spawn is a fresh enemy, so it starts at the full HP just computed.
        expect(lowBand.currentHp).toBe(lowBand.maxHp);
        expect(highBand.currentHp).toBe(highBand.maxHp);

        // Damage comes out of the same call as the HP, so it must not stay
        // flat across bands while HP scales.
        expect(highBand.damagePerHit).toBeGreaterThan(lowBand.damagePerHit);
        expect(highBand.castDamage).toBeGreaterThan(lowBand.castDamage);
      });

      it('is seeded into zone 1 on the same stat line a level-2 spawn gets', async () => {
        const char = await createTestCharacter();
        const spawned = await spawnAt(char, 4000, -4000, 2);

        // Both insert sites must agree. A literal left behind at either
        // one is invisible at level 2 today and only shows up here once
        // the config's archetype base moves.
        const [seeded] = await sqlRows(
          char.token,
          'SELECT max_hp, current_hp, alive FROM enemy WHERE pos_x = ' +
            SEEDED_X +
            ' AND pos_y = ' +
            SEEDED_Y,
        );
        if (!seeded)
          throw new Error('no seeded zone-1 enemy found at its spawn tile');

        expect(Number(seeded.max_hp)).toBe(spawned.maxHp);
        // A seeded enemy an earlier test already killed reads 0 until its
        // respawn lands, so the full-HP claim only binds while it is up.
        if (seeded.alive) expect(Number(seeded.current_hp)).toBe(spawned.maxHp);
      });
    });
  },
);
