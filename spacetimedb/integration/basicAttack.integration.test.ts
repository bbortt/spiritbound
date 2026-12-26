// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * spacetimedb/integration/basicAttack.integration.test.ts — the enemy swing
 * against a LIVE published instance: a real enemy tick, real damage applied to
 * real character rows, read back over SQL.
 *
 * This is the suite that matters for the swing, because the change is in
 * `enemyTick`'s state machine and nothing in the unit tests reaches it.
 *
 * Precondition: a SpacetimeDB instance for database "spiritbound" must already
 * be running and published — see death.integration.test.ts's header.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { callReducer, sqlRows, isServerUp } from './client';
import { createTestCharacter, type TestCharacter } from './helpers';
import { verifies, SwTraceables } from '../../src/clew/traceables/clew';
import config from '../../content/config.json';

const ENEMY_LEVEL = 2;

beforeAll(async () => {
  const up = await isServerUp();
  if (!up) {
    throw new Error(
      'basic-attack suite: no SpacetimeDB instance reachable — run ' +
        '`pnpm run db:start` and `pnpm run spacetime:publish:local` first',
    );
  }
});

async function currentHp(char: TestCharacter): Promise<number> {
  const [row] = await sqlRows(
    char.token,
    `SELECT current_hp FROM character WHERE character_id = ${char.characterId}`,
  );
  if (!row) throw new Error(`currentHp: no character ${char.characterId}`);
  return Number(row.current_hp);
}

/** Park an enemy on the character's own tile and let the tick pick it up. */
async function spawnOnTop(char: TestCharacter): Promise<void> {
  await callReducer(char.token, 'spawn_enemy', {
    zoneId: 1,
    x: char.x,
    y: char.y,
    level: ENEMY_LEVEL,
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

verifies(
  SwTraceables.SW_070_AN_ENEMY_IN_REACH_SWINGS_AT_ITS_OWN_TARGET_ON_ITS_OWN_CADENCE,
  () => {
    describe('an enemy in reach of its target', () => {
      it('lands more damage than the cast alone could in the window', async () => {
        const char = await createTestCharacter();
        const before = await currentHp(char);
        await spawnOnTop(char);

        // 5s, not 4: the first swing cannot land before the telegraph has
        // finished and the cast has stamped its clock, which puts it 3.5-4.0s
        // after the spawn depending on where the spawn fell against the 500ms
        // tick. 4s straddled that edge. Still far short of killing 100 HP.
        await sleep(5000);

        const taken = before - (await currentHp(char));

        // Only one cast can complete in 5 seconds — 1.8s of telegraph from
        // engaging, then a 3s cooldown puts the second past 4.8s and the
        // telegraph after it past 6.6s — so anything
        // beyond a single cast's worth came from a source that is not the cast.
        // Mitigation only ever shrinks both numbers, so the inequality holds
        // whatever the defender's stats are.
        const SEEDED_CAST_DAMAGE = 15;
        expect(taken).toBeGreaterThan(SEEDED_CAST_DAMAGE);
      });

      it('hits the character it is holding and not the one beside them', async () => {
        const target = await createTestCharacter();
        const bystander = await createTestCharacter();

        // Inside the cast radius (attackRangePx x castRadiusRatio) but further
        // from the enemy than the target, so aggro picks the target and the
        // bystander only ever takes the AoE.
        const offset = Math.floor(config.enemies.attackRangePx / 2);
        await callReducer(bystander.token, 'move', {
          x: target.x + offset,
          y: target.y,
        });
        bystander.x = target.x + offset;
        bystander.y = target.y;

        const targetBefore = await currentHp(target);
        const bystanderBefore = await currentHp(bystander);
        await spawnOnTop(target);

        await sleep(5000);

        const targetTaken = targetBefore - (await currentHp(target));
        const bystanderTaken = bystanderBefore - (await currentHp(bystander));

        // The swing is single-target by construction — it resolves against
        // targetCharacterId, not against a radius — so the character being held
        // must take strictly more than the one standing next to them.
        expect(targetTaken).toBeGreaterThan(bystanderTaken);
      });
    });
  },
);
