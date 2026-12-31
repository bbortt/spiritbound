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

/** The cursor on the ground plane: the one conversion from input to world. */
export const cursorToWorld = realizes(
  ARCH_020,
  function cursorToWorld(
    camera: { getWorldPoint(x: number, y: number): { x: number; y: number } },
    pointer: { x: number; y: number },
    k: number = WORLD_VERTICAL_SCALE,
  ): { x: number; y: number } {
    const render = camera.getWorldPoint(pointer.x, pointer.y);
    return renderToWorld(render.x, render.y, k);
  },
);

// Named by what they call, not by Phaser's types, so this module loads in a
// unit test.
interface Flat {
  setPosition(x: number, y: number): unknown;
  setScale(x: number, y: number): unknown;
}
interface Upright {
  setPosition(x: number, y: number): unknown;
  setDepth(depth: number): unknown;
}

/**
 * Foreshortens a drawing whose own origin is at a world position. One that
 * draws in absolute world coordinates has its origin at 0, 0.
 */
export function layOnGround(
  drawing: Flat,
  x: number,
  y: number,
  k: number = WORLD_VERTICAL_SCALE,
) {
  const at = worldToRender(x, y, k);
  drawing.setPosition(at.x, at.y);
  drawing.setScale(1, k);
}

/** Moves a figure or prop to where it stands, in front of what is north of it. */
export function standOnGround(
  figure: Upright,
  x: number,
  y: number,
  k: number = WORLD_VERTICAL_SCALE,
) {
  const at = worldToRender(x, y, k);
  figure.setPosition(at.x, at.y);
  figure.setDepth(groundDepth(y));
}
