// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, it, expect } from 'vitest';
import {
  SHAPE_GEOMETRY,
  shapeHitsCircle,
  strokeArea,
  type CastShape,
} from './castGeometry';
import {
  verifies,
  SwTraceables,
  ConTraceables,
} from '../../src/clew/traceables/clew';

const R = 24;

verifies(
  SwTraceables.SW_064_CAST_GEOMETRY_IS_DERIVED_FROM_THE_CARDS_SHAPE_NOT_STORED_PER_CARD,
  () => {
    describe('SHAPE_GEOMETRY', () => {
      it('resolves every shape, with arc wider than cone and line narrower', () => {
        const shapes: CastShape[] = ['line', 'cone', 'arc', 'circle'];
        for (const s of shapes)
          expect(SHAPE_GEOMETRY[s].range).toBeGreaterThan(0);
        expect(SHAPE_GEOMETRY.arc.halfAngle!).toBeGreaterThan(
          SHAPE_GEOMETRY.cone.halfAngle!,
        );
        expect(SHAPE_GEOMETRY.line.halfAngle!).toBeLessThan(
          SHAPE_GEOMETRY.cone.halfAngle!,
        );
        expect(SHAPE_GEOMETRY.circle.halfAngle).toBeNull();
      });
    });

    describe('shapeHitsCircle', () => {
      it('a circle connects with a target in range on every bearing', () => {
        const d = 150;
        for (let i = 0; i < 2000; i++) {
          const a = (i / 2000) * 2 * Math.PI;
          // Aim is fixed along +x; the target sweeps the whole circle around it.
          expect(
            shapeHitsCircle(
              'circle',
              Math.cos(a) * d,
              Math.sin(a) * d,
              0,
              0,
              1,
              0,
              R,
            ),
          ).toBe(true);
        }
      });

      it('a circle still stops at its range', () => {
        const { range } = SHAPE_GEOMETRY.circle;
        expect(shapeHitsCircle('circle', range + R + 1, 0, 0, 0, 1, 0, R)).toBe(
          false,
        );
      });

      it('a cone misses a target directly behind the caster', () => {
        expect(shapeHitsCircle('cone', -150, 0, 0, 0, 1, 0, R)).toBe(false);
      });

      it('a line reaches further than a cone along the aim', () => {
        const x = SHAPE_GEOMETRY.cone.range + R + 20;
        expect(shapeHitsCircle('cone', x, 0, 0, 0, 1, 0, R)).toBe(false);
        expect(shapeHitsCircle('line', x, 0, 0, 0, 1, 0, R)).toBe(true);
      });
    });
  },
);

/**
 * The outline the player aims against. `strokeArea` draws the aim indicator,
 * every card's cast outline and the bare swing's, so it is the one number a
 * player reads before committing MP under permadeath — and nothing called it.
 *
 * Phaser is never constructed here: `strokeArea` only issues drawing commands,
 * so a recorder with the same method names is enough.
 */
type Call = { method: string; args: (number | boolean)[] };

/** Records what was drawn, in order, without a canvas behind it. */
function recorder() {
  const calls: Call[] = [];
  const record =
    (method: string) =>
    (...args: (number | boolean)[]) => {
      calls.push({ method, args });
      return api;
    };
  const api = {
    calls,
    beginPath: record('beginPath'),
    moveTo: record('moveTo'),
    arc: record('arc'),
    closePath: record('closePath'),
    strokePath: record('strokePath'),
    strokeCircle: record('strokeCircle'),
  };
  return api;
}

verifies(
  ConTraceables.CON_051_A_CAST_EFFECT_SHOWS_EXACTLY_THE_AREA_THE_CAST_HITS,
  () => {
    describe('strokeArea', () => {
      it('draws a full circle for a shape with no angle test', () => {
        const rec = recorder();
        strokeArea(rec, 10, 20, 1.2, 220, Math.PI);

        // A circle cast has no bearing to respect, so it must not come out as
        // an arc that leaves a seam the player could read as a gap.
        expect(rec.calls.map((call) => call.method)).toEqual(['strokeCircle']);
        expect(rec.calls[0].args).toEqual([10, 20, 220]);
      });

      it('draws a cone at exactly the aim, range and half-angle given', () => {
        const rec = recorder();
        const { range } = SHAPE_GEOMETRY.cone;
        const halfAngle = SHAPE_GEOMETRY.cone.halfAngle!;
        strokeArea(rec, 100, 50, 0.5, range, halfAngle);

        expect(rec.calls.map((call) => call.method)).toEqual([
          'beginPath',
          'moveTo',
          'arc',
          'closePath',
          'strokePath',
        ]);
        // The wedge starts at the caster and sweeps aim +/- halfAngle at
        // range — the same two numbers shapeHitsCircle tests against.
        expect(rec.calls[1].args).toEqual([100, 50]);
        expect(rec.calls[2].args).toEqual([
          100,
          50,
          range,
          0.5 - halfAngle,
          0.5 + halfAngle,
          false,
        ]);
      });

      it('never draws a cone for a half-angle of a half turn or more', () => {
        // The guard is >= PI, not > PI: at exactly PI the arc would close on
        // itself and leave a seam at the player's back.
        for (const halfAngle of [Math.PI, Math.PI + 0.5]) {
          const rec = recorder();
          strokeArea(rec, 0, 0, 0, 100, halfAngle);
          expect(rec.calls.map((call) => call.method)).toEqual([
            'strokeCircle',
          ]);
        }
      });

      it('keeps every angled shape a wedge rather than a circle', () => {
        for (const shape of ['line', 'cone', 'arc'] as const) {
          const rec = recorder();
          strokeArea(
            rec,
            0,
            0,
            0,
            SHAPE_GEOMETRY[shape].range,
            SHAPE_GEOMETRY[shape].halfAngle!,
          );
          expect(
            rec.calls.map((call) => call.method),
            shape,
          ).not.toContain('strokeCircle');
        }
      });
    });
  },
);
