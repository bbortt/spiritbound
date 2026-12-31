// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * The test-shaped reducers against a LIVE published instance: an ordinary
 * player identity is refused, and the world is unchanged by the attempt.
 *
 * Precondition: see death.integration.test.ts's header.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { callReducer, sqlRows, isServerUp } from './client';
import { createTestCharacter } from './helpers';
import { verifies, SwTraceables } from '../../src/clew/traceables/clew';

beforeAll(async () => {
  if (!(await isServerUp()))
    throw new Error(
      'owner-gate suite: no SpacetimeDB instance reachable — run ' +
        '`pnpm run spacetime:publish:local` first',
    );
}, 30_000);

verifies(
  SwTraceables.SW_096_THE_TEST_SHAPED_REDUCERS_ARE_FOR_THE_DATABASES_OWNER_ONLY,
  () => {
    describe('a test hook called by a player', () => {
      it('is refused, and writes nothing', async () => {
        const player = await createTestCharacter('NotTheOwnerSpirit');
        const exact = { exactSender: true };

        const enemiesBefore = await sqlRows(
          player.token,
          `SELECT enemy_id FROM enemy WHERE pos_x = ${player.x} AND pos_y = ${player.y}`,
        );
        const [xpBefore] = await sqlRows(
          player.token,
          `SELECT xp FROM character WHERE character_id = ${player.characterId}`,
        );

        await expect(
          callReducer(
            player.token,
            'spawn_enemy',
            { zoneId: 1, x: player.x, y: player.y, level: 2 },
            exact,
          ),
        ).rejects.toThrow(/spawn_enemy is a test hook/);

        await expect(
          callReducer(
            player.token,
            'grant_xp',
            { characterId: player.characterId, amount: 100_000 },
            exact,
          ),
        ).rejects.toThrow(/grant_xp is a test hook/);

        await expect(
          callReducer(
            player.token,
            'spawn_item_drop',
            { characterId: player.characterId, itemDefId: 1 },
            exact,
          ),
        ).rejects.toThrow(/spawn_item_drop is a test hook/);

        expect(
          await sqlRows(
            player.token,
            `SELECT enemy_id FROM enemy WHERE pos_x = ${player.x} AND pos_y = ${player.y}`,
          ),
          'no enemy was spawned',
        ).toEqual(enemiesBefore);
        expect(
          await sqlRows(
            player.token,
            `SELECT xp FROM character WHERE character_id = ${player.characterId}`,
          ),
          'no XP was granted',
        ).toEqual([xpBefore]);
        expect(
          await sqlRows(
            player.token,
            `SELECT item_drop_id FROM item_drop WHERE zone_id = 1 AND pos_x = ${player.x} AND pos_y = ${player.y}`,
          ),
          'no item was dropped',
        ).toEqual([]);
      }, 60_000);
    });
  },
);
