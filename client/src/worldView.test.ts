// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, expect, it } from 'vitest';
import { ATTACK_DEPTH } from './castEffects';
import { WORLD_H } from './entryZone';
import { groundDepth, renderToWorld, worldToRender } from './worldView';
import { ArchTraceables, verifies } from '../../src/clew/traceables/clew';

const POINTS = [
  [0, 0],
  [360, 360],
  [1234.5, 2879],
  [-80, -12.25],
];

verifies(
  ArchTraceables.ARCH_020_ONE_MODULE_PROJECTS_THE_EUCLIDEAN_WORLD_AT_THE_RENDER_BOUNDARY,
  () => {
    describe('worldToRender and renderToWorld', () => {
      it.each([0.5, 0.65, 1])('round-trip at a factor of %s', (k) => {
        for (const [x, y] of POINTS) {
          const render = worldToRender(x, y, k);
          const world = renderToWorld(render.x, render.y, k);
          expect(world.x).toBeCloseTo(x);
          expect(world.y).toBeCloseTo(y);
        }
      });

      it('foreshorten y only', () => {
        expect(worldToRender(100, 100, 0.5)).toEqual({ x: 100, y: 50 });
      });

      it('change nothing at a factor of 1', () => {
        for (const [x, y] of POINTS) {
          expect(worldToRender(x, y, 1)).toEqual({ x, y });
          expect(renderToWorld(x, y, 1)).toEqual({ x, y });
        }
      });
    });

    describe('groundDepth', () => {
      it('draws the object further south in front', () => {
        expect(groundDepth(361)).toBeGreaterThan(groundDepth(360));
      });

      it('stays between the ground effects and the hit flash', () => {
        expect(groundDepth(0)).toBeGreaterThan(ATTACK_DEPTH);
        expect(groundDepth(WORLD_H)).toBeLessThan(1.5);
      });
    });
  },
);
