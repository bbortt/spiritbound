// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * spacetimedb/integration/bag.integration.test.ts — the marks sink, end to end
 * against a LIVE published instance: real kills paying real marks, a real
 * `expand_bag` call spending them, and the character row read back over SQL.
 *
 * Precondition: a SpacetimeDB instance for database "spiritbound" must already
 * be running and published — see death.integration.test.ts's header.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { callReducer, sqlRows, isServerUp, ReducerError } from './client';
import {
  createTestCharacter,
  characterMarks,
  killOneEnemy,
  type TestCharacter,
} from './helpers';
import { verifies, SwTraceables } from '../../src/clew/traceables/clew';
import config from '../../content/config.json';

const INVENTORY = config.inventory;

beforeAll(async () => {
  const up = await isServerUp();
  if (!up) {
    throw new Error(
      'bag integration suite: no SpacetimeDB instance reachable — run ' +
        '`pnpm run db:start` and `pnpm run spacetime:publish:local` first',
    );
  }
});

async function bagSlots(char: TestCharacter): Promise<number> {
  const [row] = await sqlRows(
    char.token,
    `SELECT bag_slots FROM character WHERE character_id = ${char.characterId}`,
  );
  if (!row) throw new Error(`bagSlots: no character ${char.characterId}`);
  return Number(row.bag_slots);
}

/** Kills until the character can afford `cost`, so the marks are really earned. */
async function earnMarks(char: TestCharacter, cost: number): Promise<void> {
  // A bounded loop rather than `while (marks < cost)`: a kill that pays nothing
  // — the killer has out-levelled the zone — would otherwise spin here forever.
  const maxKills = Math.ceil(cost / config.currency.marksPerKill) + 5;
  for (let i = 0; i < maxKills; i++) {
    if ((await characterMarks(char)) >= cost) return;
    await killOneEnemy(char);
  }
  throw new Error(
    `earnMarks: ${maxKills} kills did not reach ${cost} marks — ` +
      `at ${config.currency.marksPerKill} per kill, something stopped paying`,
  );
}

verifies(
  SwTraceables.SW_068_A_BAG_ROW_COSTS_MARKS_AND_THE_PRICE_CLIMBS_WITH_EACH_ROW_BOUGHT,
  () => {
    describe('expand_bag against a live module', () => {
      it('opens a life at the configured starting size', async () => {
        const char = await createTestCharacter();
        expect(await bagSlots(char)).toBe(
          INVENTORY.startRows * INVENTORY.slotsPerRow,
        );
      });

      it('sells a row for marks, deducting and widening in one write', async () => {
        const char = await createTestCharacter();
        const cost = INVENTORY.rowCostMarks;
        await earnMarks(char, cost);

        const before = await characterMarks(char);
        await callReducer(char.token, 'expand_bag', {});

        expect(await bagSlots(char)).toBe(
          INVENTORY.startRows * INVENTORY.slotsPerRow + INVENTORY.slotsPerRow,
        );
        expect(await characterMarks(char)).toBe(before - cost);
      });

      it('refuses a character who cannot pay, and widens nothing', async () => {
        const char = await createTestCharacter();
        // A fresh life has no marks at all, so the first row is already out of
        // reach — the cheapest possible version of "cannot pay".
        expect(await characterMarks(char)).toBe(0);

        await expect(callReducer(char.token, 'expand_bag', {})).rejects.toThrow(
          ReducerError,
        );

        expect(await bagSlots(char)).toBe(
          INVENTORY.startRows * INVENTORY.slotsPerRow,
        );
      });

      it('charges more for the second row than the first', async () => {
        const char = await createTestCharacter();
        const first = INVENTORY.rowCostMarks;
        const second = INVENTORY.rowCostMarks * 2;

        await earnMarks(char, first);
        const beforeFirst = await characterMarks(char);
        await callReducer(char.token, 'expand_bag', {});
        expect(await characterMarks(char)).toBe(beforeFirst - first);

        await earnMarks(char, second);
        const beforeSecond = await characterMarks(char);
        await callReducer(char.token, 'expand_bag', {});

        expect(await characterMarks(char)).toBe(beforeSecond - second);
        expect(await bagSlots(char)).toBe(
          (INVENTORY.startRows + 2) * INVENTORY.slotsPerRow,
        );
      });
    });
  },
);
