// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { MILESTONE_ID_MAX } from '../../client/src/tutorialHints';
import {
  verifies,
  ConTraceables,
  SwTraceables,
} from '../../src/clew/traceables/clew';

/**
 * A table that is declared but left out of `schema({...})` fails nowhere a
 * developer looks: the unit suite never imports the module (it needs
 * `spacetime:sys`), the esbuild bundle only has to resolve, and there is no
 * tsconfig covering `spacetimedb/`. The first symptom is `publish` dying in CI
 * with `Missing type name for RowBuilder`, because the reducer's scheduled-row
 * type was never registered. So check the source text instead.
 */
const SOURCE = readFileSync(
  fileURLToPath(new URL('./index.ts', import.meta.url)),
  'utf8',
);

function snakeToCamel(name: string): string {
  return name.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}

describe('schema registration', () => {
  it('registers every declared table', () => {
    const declared = [
      ...SOURCE.matchAll(/table\(\s*\{\s*name:\s*'([a-z0-9_]+)'/g),
    ].map((match) => snakeToCamel(match[1]!));
    expect(declared.length).toBeGreaterThan(0);

    const schemaBlock = /const db = schema\(\{([^}]*)\}\);/.exec(SOURCE)?.[1];
    const registered = new Set(
      (schemaBlock ?? '')
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean),
    );

    expect([...new Set(declared)].filter((t) => !registered.has(t))).toEqual(
      [],
    );
  });
});

/**
 * `db.init` runs once per database, on its very first publish — so a repeating
 * schedule whose row is only inserted there never starts on a database that
 * already exists. Regen shipped exactly that way and sat dead. The fix is that
 * every repeating schedule is seeded from one idempotent helper called from
 * both `init` and `clientConnected`; these assertions are what stops the next
 * schedule from being added straight into `init` again.
 */
describe('repeating schedule startup', () => {
  const ENSURE = '_ensureRepeatingSchedules';

  const helperBody =
    /function _ensureRepeatingSchedules\(ctx: any\): void \{([\s\S]*?)\n\}/.exec(
      SOURCE,
    )?.[1] ?? '';

  it('seeds every repeating schedule from the shared helper', () => {
    // A repeating schedule is one inserted with an Interval; one-shot
    // schedules (enemyRespawnSchedule) are inserted per event and correctly
    // absent from the helper.
    //
    // The inner `(?:(?!\.insert\()[\s\S])*?` refuses to cross into another
    // insert call, so each match stays within its own. A plain `[\s\S]*?`
    // would run from a one-shot insert straight through to the next repeating
    // one's `interval(` and misread the one-shot as repeating — which today
    // is masked only by enemyRespawnSchedule happening to be the last
    // schedule insert in the file.
    const repeating = [
      ...SOURCE.matchAll(
        /ctx\.db\.(\w+Schedule)\.insert\(\{(?:(?!\.insert\()[\s\S])*?ScheduleAt\.interval\(/g,
      ),
    ].map((match) => match[1]!);
    expect(repeating.length).toBeGreaterThan(0);

    const seeded = [
      ...helperBody.matchAll(/ctx\.db\.(\w+Schedule)\.insert\(/g),
    ].map((match) => match[1]!);
    expect([...new Set(repeating)].sort()).toEqual([...new Set(seeded)].sort());

    // Sets above would hide a second insert for a table the helper already
    // seeds — put the old unguarded block back into `init` beside the helper
    // call and a fresh database gets two regen rows, double regen, and a
    // green suite. Each repeating schedule is inserted in exactly one place.
    expect(repeating).toEqual([...new Set(repeating)]);
  });

  it('guards each insert so re-running cannot double-schedule', () => {
    const inserts = [
      ...helperBody.matchAll(/ctx\.db\.(\w+Schedule)\.insert\(/g),
    ].map((match) => match[1]!);
    for (const table of inserts) {
      expect(helperBody).toContain(`[...ctx.db.${table}].length === 0`);
    }
  });

  it.each(['db.init', 'db.clientConnected'])(
    'calls the helper from %s',
    (hook) => {
      const body = new RegExp(
        `${hook}\\(\\(ctx\\) => \\{([\\s\\S]*?)\\n\\}\\)`,
      ).exec(SOURCE)?.[1];
      expect(body).toBeDefined();
      expect(body).toContain(ENSURE);
    },
  );
});

/**
 * `personalSpirit.level` is stored rather than derived on read, so retuning
 * `computeSpiritLevel` strands every existing spirit on the old curve until
 * its owner burns another card — and hand slots, attunement budgets and the
 * rarity ceiling all read that stale column. Login is where the correction
 * belongs; this holds it there.
 */
describe('spirit level reconciliation', () => {
  it('re-derives the stored level on connect', () => {
    const body = /db\.clientConnected\(\(ctx\) => \{([\s\S]*?)\n\}\)/.exec(
      SOURCE,
    )?.[1];
    expect(body).toContain('_reconcileSpiritLevel');
  });

  it('derives the level from bondXp rather than trusting the column', () => {
    const helper =
      /function _reconcileSpiritLevel\(ctx: any\): void \{([\s\S]*?)\n\}/.exec(
        SOURCE,
      )?.[1];
    expect(helper).toBeDefined();
    expect(helper).toContain('computeSpiritLevel(spirit.bondXp)');
    // Writing unconditionally would update every spirit row on every single
    // connect, which is the cost this guard exists to avoid.
    expect(helper).toContain('if (derived === spirit.level) return;');
  });
});

/**
 * `markMilestoneSeen` is a public reducer taking an unconstrained `u32` and
 * appending to a growing array on a row read on every connect. Both of its
 * guards — the range check and the dedupe — have to run *before* the append,
 * and neither is reachable from a pure function, so the order is asserted
 * against the source the same way the schedule invariant above is.
 */
verifies(
  [
    SwTraceables.SW_061_MARK_MILESTONE_SEEN_RECORDS_AN_ID_ONCE_PER_ACCOUNT,
    ConTraceables.CON_038_A_MILESTONE_ID_OUTSIDE_THE_SERVERS_CEILING_IS_REJECTED,
  ],
  () => {
    describe('markMilestoneSeen guards', () => {
      const body =
        /export const markMilestoneSeen = [\s\S]*?\n\);/.exec(SOURCE)?.[0] ??
        '';

      it('is declared at all', () => {
        expect(body).not.toBe('');
      });

      it('reads the sender account and rejects an uninitialised one', () => {
        expect(body).toContain('ctx.db.accountProgress.accountIdentity.find(');
        expect(body).toContain('if (!progress)');
      });

      it('bounds the id against the declared ceiling before storing it', () => {
        expect(body).toContain(
          'milestoneId < 1 || milestoneId > MILESTONE_ID_MAX',
        );
        // Rejected, not clamped and not ignored: a silently dropped id leaves the
        // client believing the hint was recorded and re-shows it forever.
        expect(body).toMatch(/milestoneId < 1[\s\S]*?throw new SenderError/);
      });

      it('dedupes before appending, and the guards precede the write', () => {
        expect(body).toContain(
          'if (progress.unlockedMilestoneIds.includes(milestoneId)) return;',
        );

        const rangeAt = body.indexOf('milestoneId < 1');
        const dedupeAt = body.indexOf('.includes(milestoneId)');
        const writeAt = body.indexOf('.update({');
        expect(rangeAt).toBeGreaterThan(-1);
        expect(dedupeAt).toBeGreaterThan(rangeAt);
        expect(writeAt).toBeGreaterThan(dedupeAt);
      });

      /**
       * The ceiling is declared twice, and only this copy rejects. If the client's
       * copy ever sits above it, every hint above the server's bound throws inside
       * a reducer call the client logs and forgets, so the hint is never recorded
       * and re-shows on every session.
       */
      it('shares its ceiling with the client that enforces it locally', () => {
        const declared = /const MILESTONE_ID_MAX = (\d+);/.exec(SOURCE)?.[1];
        expect(Number(declared)).toBe(MILESTONE_ID_MAX);
      });
    });
  },
);
