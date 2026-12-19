// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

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
    const repeating = [
      ...SOURCE.matchAll(
        /ctx\.db\.(\w+Schedule)\.insert\(\{[\s\S]*?ScheduleAt\.interval\(/g,
      ),
    ].map((match) => match[1]!);
    expect(repeating.length).toBeGreaterThan(0);

    const seeded = [
      ...helperBody.matchAll(/ctx\.db\.(\w+Schedule)\.insert\(/g),
    ].map((match) => match[1]!);
    expect([...new Set(repeating)].sort()).toEqual([...new Set(seeded)].sort());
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
