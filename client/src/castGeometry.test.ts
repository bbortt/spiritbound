// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, it, expect } from 'vitest';
import {
  SHAPE_GEOMETRY,
  shapeHitsCircle,
  type CastShape,
} from './castGeometry';
import { verifies, SwTraceables } from '../../src/clew/traceables/clew';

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
