// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * Unit tests — no server needed, and not part of the integration suite.
 *
 * The give-up messages are the whole point of issue #153: a red run that
 * diagnoses itself wrongly costs the next reader the reruns the message exists
 * to save. They only ever run on failure, so nothing in the passing suite
 * exercises them; these tests do.
 *
 * They also pin the mirror `helpers.ts` prices its "these enemies can never
 * drop that" verdicts with. A mirror nobody checks goes stale in silence: if
 * the module's headroom moves and this does not, the verdicts start sending
 * readers to the content files for a roll that is perfectly possible. The
 * module's internals cannot be imported here (the bundle targets
 * `spacetime:sys`), so the constant is read off the source.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { FARM_ENEMY_LEVEL, FARM_DROP_MAX_LEVEL, luckVerdict } from './helpers';

const MODULE_SOURCE = readFileSync(
  new URL('../src/index.ts', import.meta.url),
  'utf-8',
);

describe('FARM_DROP_MAX_LEVEL', () => {
  it("mirrors the module's DROP_LEVEL_HEADROOM", () => {
    const headroom = Number(
      MODULE_SOURCE.match(/const DROP_LEVEL_HEADROOM = (\d+)/)?.[1],
    );
    expect(
      FARM_DROP_MAX_LEVEL,
      'helpers.ts must mirror index.ts DROP_LEVEL_HEADROOM — read the ' +
        'constant off the source here and update FARM_DROP_MAX_LEVEL to match',
    ).toBe(FARM_ENEMY_LEVEL + headroom);
  });
});

describe('luckVerdict', () => {
  it('prices a lost run against the shipped roll', () => {
    const verdict = luckVerdict('item drops', 60, 0.2);

    expect(verdict).toContain('zero item drops over 60 kills');
    expect(verdict).toContain('1-in-652,530');
    expect(verdict).toContain('at the shipped 20% roll');
    expect(verdict).toContain('luck rather than a regression');
    expect(verdict).toContain('re-publish to a fresh database');
    // Long odds need no percentage: printing "100%" beside them would
    // contradict the sentence it sits in.
    expect(verdict).not.toContain('chance');
  });

  it('says what a modest budget actually bought, and what would make it evidence', () => {
    const verdict = luckVerdict('rare cards', 100, 0.03);

    expect(verdict).toContain('zero rare cards over 100 kills');
    expect(verdict).toMatch(/1-in-[\d,]+ event at the shipped 3% roll/);
    expect(verdict).toContain('and this budget gave it a 95.2% chance');
    expect(verdict).toContain('Only a repeat after that points at the roll');
  });

  it('names the budget when most rounds never reached the roll', () => {
    // 1 kill out of 60 rounds: pricing the roll from that one kill would hand
    // the reader odds that read as bad luck when the budget is what ran out.
    const verdict = luckVerdict('item drops', 1, 0.2, 59);

    expect(verdict).toContain('only 1 of 60 rounds ended in a kill');
    expect(verdict).toContain('the swing budget');
    expect(verdict).not.toContain('1-in-');
  });

  it('says the budget is short when the roll misses almost every time anyway', () => {
    // One kill at 20% is a 1-in-1 outcome — calling that "luck" would be the
    // same misdiagnosis in the other direction.
    const verdict = luckVerdict('item drops', 1, 0.2);

    expect(verdict).toContain('over 1 kill is');
    expect(verdict).toContain(
      'what the shipped 20% roll does just about every time',
    );
    expect(verdict).toContain('the budget is what is short');
  });

  it('says the roll can never produce it, rather than calling it luck', () => {
    expect(luckVerdict('legendary cards', 80, 0)).toContain(
      'cannot produce legendary cards at all',
    );
  });

  it('says nothing rolled when the budget landed no kill at all', () => {
    expect(luckVerdict('item drops', 0, 0.2)).toContain('no kill ever landed');
  });
});
