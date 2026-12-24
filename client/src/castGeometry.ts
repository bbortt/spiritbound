// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { realizes, SwTraceables } from '../../src/clew/traceables/clew';
import { coneHitsCircle } from './hitCone';
import type { ShapeType } from './generated/types';

export type CastShape = 'line' | 'cone' | 'arc' | 'circle';

/**
 * The module declares every enum variant in lower case, but the generated
 * client bindings arrive PascalCase — `{ tag: 'Cone' }` — so the two ends of
 * the wire spell the same variant differently. This map is the single place
 * that crossing happens, for a card's shape and a weapon's alike, and
 * `Record<ShapeType['tag'], …>` makes a variant added upstream a compile error
 * rather than an `undefined` lookup.
 */
export const CAST_SHAPE_OF: Record<ShapeType['tag'], CastShape> = {
  Cone: 'cone',
  Line: 'line',
  Arc: 'arc',
  Circle: 'circle',
};

/**
 * Reach and width per card shape, anchored on Ember Strike's shipped cone.
 * `halfAngle` is null for `circle`, which has no angle test. Cosmetic `color`
 * lives here too so the telegraph and the HUD slot agree without a per-card
 * column.
 */
export const SHAPE_GEOMETRY: Record<
  CastShape,
  { range: number; halfAngle: number | null; color: number }
> = {
  line: { range: 460, halfAngle: (10 * Math.PI) / 180, color: 0x66ccff },
  cone: { range: 320, halfAngle: (30 * Math.PI) / 180, color: 0xff7700 },
  arc: { range: 260, halfAngle: (75 * Math.PI) / 180, color: 0xcc66ff },
  circle: { range: 220, halfAngle: null, color: 0x66ff99 },
};

/**
 * Does a cast of `shape` from (ox, oy) along the unit vector (nx, ny) connect
 * with a target circle?
 *
 * `circle` is a bare distance check rather than a π half-angle through
 * coneHitsCircle: cos(π) is exactly -1 but the dot product for a target
 * directly behind lands just under it on a share of bearings, so the angle
 * test whiffs point-blank.
 *
 * `range` overrides the shape table's reach, for a basic attack whose reach
 * comes from the weapon; the angle still comes from the table.
 */
export const shapeHitsCircle = realizes(
  SwTraceables.SW_064_CAST_GEOMETRY_IS_DERIVED_FROM_THE_CARDS_SHAPE_NOT_STORED_PER_CARD,
  function shapeHitsCircle(
    shape: CastShape,
    ex: number,
    ey: number,
    ox: number,
    oy: number,
    nx: number,
    ny: number,
    targetRadius: number,
    range: number = SHAPE_GEOMETRY[shape].range,
  ): boolean {
    const { halfAngle } = SHAPE_GEOMETRY[shape];
    if (halfAngle === null)
      return Math.hypot(ex - ox, ey - oy) <= range + targetRadius;
    return coneHitsCircle(
      ex,
      ey,
      ox,
      oy,
      nx,
      ny,
      range,
      halfAngle,
      targetRadius,
    );
  },
);
