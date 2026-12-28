// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * The order the taunt writes in is the whole of the ordering hazard issue #151
 * names, and `_tauntEnemy` cannot be called from here: `spacetimedb/src/index.ts`
 * pulls `spacetime:sys`, whose protocol the ESM loader rejects — the same
 * reason `schemaRegistration.test.ts` reads the module's source instead of
 * loading it. So the sequence is asserted on the source, and what it pins is
 * the observable consequence: the acquisition rewrites the enemy row from the
 * snapshot this cast read *before* writing anything, so a window written ahead
 * of it is carried away by that update and the taunt keeps nothing.
 */
const SOURCE = readFileSync(
  fileURLToPath(new URL('./index.ts', import.meta.url)),
  'utf8',
);

/** Everything from the taunt rule's declaration to the end of its body. */
function tauntRuleBody(): string {
  const start = SOURCE.indexOf('const _tauntEnemy = realizes(');
  expect(start, 'the taunt rule must still exist').toBeGreaterThan(-1);
  const end = SOURCE.indexOf('\n);\n', start);
  expect(end, 'the taunt rule body must still close').toBeGreaterThan(start);
  return SOURCE.slice(start, end);
}

describe('a taunt writes its three steps in the order the issue fixes', () => {
  it('runs combat initialisation before the ledger and the window', () => {
    const body = tauntRuleBody();
    const acquisition = body.indexOf("aggroState: { tag: 'chasing' }");
    const parityFigure = body.indexOf('computeTauntThreat(');
    const forcedWindow = body.indexOf('forcedTargetCharacterId: characterId');

    expect(acquisition, 'the acquisition step must exist').toBeGreaterThan(-1);
    expect(parityFigure, 'the parity figure must exist').toBeGreaterThan(-1);
    expect(forcedWindow, 'the window write must exist').toBeGreaterThan(-1);

    // Swap these two and the acquisition's update — built from the row this
    // cast read before it wrote anything — carries no window at all: the taunt
    // buys a target the enemy never keeps, and only the parity figure is left.
    expect(acquisition).toBeLessThan(forcedWindow);
    // The figure is measured over the ledger as the initialisation leaves it,
    // so a delete that initialisation performs can neither be read past nor
    // wipe a figure already written.
    expect(acquisition).toBeLessThan(parityFigure);
  });

  it('stamps the window onto the row the acquisition just wrote', () => {
    const body = tauntRuleBody();
    const acquisition = body.indexOf("aggroState: { tag: 'chasing' }");
    const reRead = body.indexOf(
      'ctx.db.enemy.enemyId.find(e.enemyId) ?? enemy',
    );

    expect(reRead, 'the window write must re-read the row').toBeGreaterThan(-1);
    // Not the snapshot step 1 started from: the window has to land on the row
    // as it is *after* the acquisition, not as it was before it.
    expect(acquisition).toBeLessThan(reRead);
  });
});

describe('a live window beats every acquisition rule, not only proximity', () => {
  it('consults the gate on the walk home that breaks off', () => {
    const start = SOURCE.indexOf("decision.kind === 'reaggro'");
    expect(start, 'the reaggro branch must still exist').toBeGreaterThan(-1);
    const end = SOURCE.indexOf("decision.kind === 'arrived'", start);
    expect(end, 'the reaggro branch must still close').toBeGreaterThan(start);
    const branch = SOURCE.slice(start, end);

    // The spec says the forced target beats every other rule; `resetting` is
    // the only state whose own branch never reads `targetCharacterId`, so this
    // acquisition is the one that silently fell back to the proximity scan.
    expect(branch).toContain('_forcedTargetDecision(ctx, e)');
    expect(branch).toContain('forced.characterId');
  });
});
