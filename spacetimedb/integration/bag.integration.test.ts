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
  FARM_ENEMY_LEVEL,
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

/**
 * What the give-up below has to report: the numbers a stalled farm actually
 * saw, plus the two named game rules that can stall it. The old message —
 * `something stopped paying` — named neither, so it read as a broken currency
 * (issue #153); this says which of the rules fired instead.
 */
async function earnMarksReport(
  char: TestCharacter,
  headline: string,
  killFailed: boolean,
): Promise<string> {
  const [row] = await sqlRows(
    char.token,
    `SELECT alive, level, marks, zone_id FROM character WHERE character_id = ${char.characterId}`,
  );
  if (!row) return `${headline} — and no character row to read the cause from`;

  const marks = Number(row.marks);
  const level = row.level as number;

  // Death outranks every other reading — it is what actually stopped the farm —
  // and it is checked before the zone lookup so a zone row this token cannot
  // see never hides it.
  if (!row.alive)
    return (
      `${headline} — after it, the character was dead holding ${marks} marks: ` +
      'death destroys the marks a life was carrying, so the farm was earning ' +
      'into a body that could not keep them. A combat outcome, not the currency'
    );

  const [zone] = await sqlRows(
    char.token,
    `SELECT max_level FROM zone WHERE zone_id = ${row.zone_id}`,
  );
  // A missing zone row is its own answer: splicing a fallback into a sentence
  // written for a number would read as a broken diagnosis of the currency.
  if (!zone)
    return (
      `${headline} — after it, ${marks} marks at level ${level}, and zone row ` +
      `${row.zone_id} is missing, so its ceiling cannot be read. That missing ` +
      'row is the anomaly to chase, not the marks'
    );

  // A kill that failed never reached the payout, so naming the payout rule
  // would blame a rule that had no chance to fire — the misdiagnosis this
  // report exists to prevent (issue #153).
  if (killFailed)
    return (
      `${headline} — after it, ${marks} marks at level ${level} in a zone that ` +
      `tops out at ${zone.max_level}. The farm stopped on the kill itself, so ` +
      'the payout rule never came into it: the swing budget and the enemy are ' +
      'what to look at, not the currency'
    );

  // Which of the two level rules applies depends on the numbers, and naming the
  // wrong one would send the reader off to the wrong diff — the same
  // misdiagnosis, one level down (issue #153).
  const zeroXpBeyond = config.xp.levelDiffPenalty.zeroXpBeyondLevels;
  const levelGap = level - FARM_ENEMY_LEVEL;

  if (level >= zone.max_level)
    return (
      `${headline} — after it, ${marks} marks at level ${level}, and the zone ` +
      `tops out at ${zone.max_level}: the killer has out-levelled it, so its ` +
      'kills pay nothing. The level rule working, not bad luck and not the diff'
    );

  if (levelGap >= zeroXpBeyond)
    return (
      `${headline} — after it, ${marks} marks at level ${level}, ${levelGap} ` +
      `levels above the farmed enemy and at or past XP's zero cutoff ` +
      `(${zeroXpBeyond}): those kills pay nothing for that reason too. The ` +
      'level rule working, not bad luck and not the diff'
    );

  return (
    `${headline} — after it, ${marks} marks at level ${level} in a zone that ` +
    `tops out at ${zone.max_level}, well inside both level gates: those kills ` +
    `should have paid the flat ${config.currency.marksPerKill} marks. A stall ` +
    'here is the payout rule or its config, not luck — that is the diff'
  );
}

/**
 * Build the give-up error, keeping the failure that started it if the report's
 * own SQL reads fail too — a dropped connection must not be reported as a
 * farm that ran out of budget, nor the reverse.
 */
async function earnMarksFailure(
  char: TestCharacter,
  headline: string,
  killFailed: boolean,
): Promise<Error> {
  try {
    return new Error(await earnMarksReport(char, headline, killFailed));
  } catch (reportErr) {
    return new Error(
      `earnMarks: ${headline}; the state report then failed (${(reportErr as Error).message})`,
    );
  }
}

/** Kills until the character can afford `cost`, so the marks are really earned. */
async function earnMarks(char: TestCharacter, cost: number): Promise<void> {
  // A bounded loop rather than `while (marks < cost)`: a kill that pays nothing
  // — the killer has out-levelled the zone — would otherwise spin here forever.
  const maxKills = Math.ceil(cost / config.currency.marksPerKill) + 5;
  let kills = 0;

  while (kills < maxKills && (await characterMarks(char)) < cost) {
    try {
      await killOneEnemy(char);
    } catch (err) {
      // A kill that fails mid-farm (an enemy landed the last hit, say) gets the
      // same report as a loop that simply ran out of budget, rather than a
      // reducer error standing in for the whole farm.
      throw await earnMarksFailure(
        char,
        `kill ${kills + 1} of ${maxKills} failed (${(err as Error).message})`,
        true,
      );
    }
    kills++;
  }

  if ((await characterMarks(char)) >= cost) return;
  throw await earnMarksFailure(
    char,
    `${kills} kills did not reach ${cost} marks`,
    false,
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
