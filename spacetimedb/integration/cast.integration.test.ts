// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * Black-box integration tests for casting from a hand slot, against a LIVE
 * published SpacetimeDB instance — same preconditions and REST client as the
 * other *.integration.test.ts files (see client.ts).
 *
 * The slot walk is three `ctx.db` reads and is deliberately not mocked
 * (005-testing-contract §0), so its branches are covered here end to end.
 * Every test uses its own character in its own sector and its own enemy.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { callReducer, sqlRows, isServerUp } from './client';
import {
  createTestCharacter,
  findEquippedCardInstanceId,
  latestBy,
  type TestCharacter,
} from './helpers';
import {
  verifies,
  SwTraceables,
  ConTraceables,
} from '../../src/clew/traceables/clew';

beforeAll(async () => {
  if (!(await isServerUp()))
    throw new Error(
      'No SpacetimeDB instance reachable — run `pnpm run db:start` then ' +
        '`pnpm run spacetime:publish:local` first (see CLAUDE.md).',
    );
}, 30_000);

/** A fresh enemy on the character's own tile; returns its id. */
async function spawnEnemyAt(char: TestCharacter): Promise<number> {
  await callReducer(char.token, 'spawn_enemy', {
    zoneId: 1,
    x: char.x,
    y: char.y,
    level: 2,
  });
  const enemy = latestBy(
    await sqlRows(
      char.token,
      `SELECT enemy_id FROM enemy WHERE pos_x = ${char.x} AND pos_y = ${char.y} AND alive = true`,
    ),
    'enemy_id',
  );
  if (!enemy) throw new Error('spawnEnemyAt: no enemy spawned');
  return enemy.enemy_id;
}

async function enemyHp(char: TestCharacter, enemyId: number): Promise<number> {
  const [row] = await sqlRows(
    char.token,
    `SELECT current_hp FROM enemy WHERE enemy_id = ${enemyId}`,
  );
  return row.current_hp;
}

/** Every rejection must be the reducer's own SenderError, not a module panic. */
const REJECTED = /outside the active hand|Nothing equipped/;

verifies(
  SwTraceables.SW_062_DAMAGE_ENEMY_IDENTIFIES_THE_CARD_BY_THE_CALLERS_OWN_HAND_SLOT,
  () => {
    describe('damageEnemy identifies the card by hand slot', () => {
      it('a cast from the equipped slot lowers the enemy HP', async () => {
        const char = await createTestCharacter('CastSpirit');
        const enemyId = await spawnEnemyAt(char);
        const before = await enemyHp(char, enemyId);

        await callReducer(char.token, 'damage_enemy', { enemyId, handSlot: 0 });

        expect(await enemyHp(char, enemyId)).toBeLessThan(before);
      }, 30_000);

      it('a bare swing, slot -1, still lowers the enemy HP', async () => {
        const char = await createTestCharacter('SwingSpirit');
        const enemyId = await spawnEnemyAt(char);
        const before = await enemyHp(char, enemyId);

        await callReducer(char.token, 'damage_enemy', {
          enemyId,
          handSlot: -1,
        });

        expect(await enemyHp(char, enemyId)).toBeLessThan(before);
      }, 30_000);

      it('no argument can name a card definition any more', async () => {
        const char = await createTestCharacter('ForgerSpirit');
        const enemyId = await spawnEnemyAt(char);
        const before = await enemyHp(char, enemyId);

        await expect(
          callReducer(char.token, 'damage_enemy', { enemyId, cardDefId: 1 }),
        ).rejects.toThrow();

        expect(await enemyHp(char, enemyId)).toBe(before);
      }, 30_000);
    });
  },
);

verifies(
  ConTraceables.CON_039_A_CAST_FROM_AN_UNEQUIPPED_HAND_SLOT_IS_REJECTED_NOT_IGNORED,
  () => {
    describe('a cast from an unequipped hand slot is rejected', () => {
      it('an empty slot inside the cap is rejected and changes nothing', async () => {
        const char = await createTestCharacter('EmptySlotSpirit');
        const enemyId = await spawnEnemyAt(char);
        const before = await enemyHp(char, enemyId);

        // A level-1 spirit has two active slots; only slot 0 is filled.
        await expect(
          callReducer(char.token, 'damage_enemy', { enemyId, handSlot: 1 }),
        ).rejects.toThrow(REJECTED);

        expect(await enemyHp(char, enemyId)).toBe(before);
      }, 30_000);

      it('a slot above the spirit active cap is rejected and changes nothing', async () => {
        const char = await createTestCharacter('OverCapSpirit');
        const enemyId = await spawnEnemyAt(char);
        const before = await enemyHp(char, enemyId);

        await expect(
          callReducer(char.token, 'damage_enemy', { enemyId, handSlot: 7 }),
        ).rejects.toThrow(REJECTED);
        await expect(
          callReducer(char.token, 'damage_enemy', { enemyId, handSlot: -2 }),
        ).rejects.toThrow(REJECTED);

        expect(await enemyHp(char, enemyId)).toBe(before);
      }, 30_000);

      it('a slot whose card was sacrificed while equipped is rejected, not a panic', async () => {
        const char = await createTestCharacter('DanglingSpirit');
        const enemyId = await spawnEnemyAt(char);
        const before = await enemyHp(char, enemyId);

        const cardInstanceId = await findEquippedCardInstanceId(
          char.token,
          char.characterId,
        );
        await callReducer(char.token, 'sacrifice_card', { cardInstanceId });
        // The equipped_card row still points at the deleted instance.
        const dangling = await sqlRows(
          char.token,
          `SELECT equipped_card_id FROM equipped_card WHERE character_id = ${char.characterId}`,
        );
        expect(dangling).toHaveLength(1);

        await expect(
          callReducer(char.token, 'damage_enemy', { enemyId, handSlot: 0 }),
        ).rejects.toThrow(REJECTED);

        expect(await enemyHp(char, enemyId)).toBe(before);
      }, 30_000);
    });
  },
);
