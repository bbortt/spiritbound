// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, it, expect } from 'vitest';
import { buildCastDescriptors, type CardDefRow } from './castSlots';
import { SHAPE_GEOMETRY } from './castGeometry';
import { verifies, SwTraceables } from '../../src/clew/traceables/clew';

const ME = 1n;
const row = (
  slotIndex: number,
  cardInstanceId: bigint,
  characterId = ME,
  tag = 'active',
) => ({
  characterId,
  cardInstanceId,
  slotType: { tag },
  slotIndex,
});
const DEFS: Record<number, CardDefRow> = {
  10: {
    name: 'Ember Strike',
    baseShape: { tag: 'cone' },
    baseCooldown: 1.2,
    mpCost: 10,
  },
  11: {
    name: 'Frost Nova',
    baseShape: { tag: 'circle' },
    baseCooldown: 4,
    mpCost: 25,
  },
};
const INSTANCES = new Map<bigint, number>([
  [100n, 10],
  [101n, 11],
]);
const build = (
  rows: ReturnType<typeof row>[],
  cap = 4,
  defs: Record<number, CardDefRow> = DEFS,
) =>
  buildCastDescriptors(
    ME,
    cap,
    rows,
    (i) => INSTANCES.get(i),
    (d) => defs[d],
  );

verifies(
  SwTraceables.SW_063_ONE_CAST_CONTROLLER_PER_ACTIVE_HAND_SLOT_BUILT_FROM_THE_EQUIPPED_ROWS,
  () => {
    describe('buildCastDescriptors', () => {
      it('yields one descriptor per occupied slot carrying its own definition', () => {
        const out = build([row(2, 101n), row(0, 100n)]);
        expect(out.map((d) => [d.slotIndex, d.key, d.name])).toEqual([
          [0, 'ONE', 'Ember Strike'],
          [2, 'THREE', 'Frost Nova'],
        ]);
        expect(out[0]).toMatchObject({
          cooldownMs: 1200,
          mpCost: 10,
          range: SHAPE_GEOMETRY.cone.range,
          halfAngle: SHAPE_GEOMETRY.cone.halfAngle,
        });
        expect(out[1]).toMatchObject({
          cooldownMs: 4000,
          mpCost: 25,
          halfAngle: Math.PI,
        });
      });

      it('yields nothing for an empty slot', () => {
        expect(build([row(0, 100n)]).map((d) => d.slotIndex)).toEqual([0]);
      });

      it('yields no descriptor, not a placeholder, while the definition has not arrived', () => {
        expect(build([row(0, 100n)], 4, {})).toEqual([]);
        expect(build([row(0, 999n)])).toEqual([]);
      });

      it('ignores passive slots, other characters, and slots above the cap', () => {
        const out = build([
          row(0, 100n, ME, 'passive'),
          row(1, 100n, 2n),
          row(5, 101n),
        ]);
        expect(out).toEqual([]);
      });

      it('binds slot 9 to the zero key', () => {
        expect(build([row(9, 100n)], 10)[0].key).toBe('ZERO');
      });
    });
  },
);
