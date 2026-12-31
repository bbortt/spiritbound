// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { ArchTraceables, realizes } from '../../src/clew/traceables/clew';

const ARCH_020 =
  ArchTraceables.ARCH_020_ONE_MODULE_PROJECTS_THE_EUCLIDEAN_WORLD_AT_THE_RENDER_BOUNDARY;

/** Rendering decision, not a balance parameter. */
export const WORLD_VERTICAL_SCALE = 0.65;

export const worldToRender = realizes(
  ARCH_020,
  function worldToRender(
    x: number,
    y: number,
    k: number = WORLD_VERTICAL_SCALE,
  ): { x: number; y: number } {
    return { x, y: y * k };
  },
);

export const renderToWorld = realizes(
  ARCH_020,
  function renderToWorld(
    x: number,
    y: number,
    k: number = WORLD_VERTICAL_SCALE,
  ): { x: number; y: number } {
    return { x, y: y / k };
  },
);

/**
 * Depth from an object's ground contact point. Starts at 1, where figures have
 * always been drawn, and the divisor keeps it under the hit flash at 1.5 for
 * any map up to 50,000 px tall.
 */
export const groundDepth = realizes(
  ARCH_020,
  function groundDepth(worldY: number): number {
    return 1 + worldY / 100_000;
  },
);
