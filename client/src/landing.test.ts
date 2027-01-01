// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { expect, it } from 'vitest';
import { SwTraceables, verifies } from '../../src/clew/traceables/clew';
import { BACKGROUNDS, pickBackground } from './landing';

// A glob rather than node:fs: this package is browser-only, without node types.
const files = Object.keys(import.meta.glob('../public/landing/*.webp'));

verifies(SwTraceables.SW_100_A_LANDING_PAGE_STANDS_BEFORE_THE_GAME, () => {
  it('can show every drawing, at both ends of the random range too', () => {
    const n = BACKGROUNDS.length;
    expect(BACKGROUNDS.map((_, i) => pickBackground((i + 0.5) / n))).toEqual(
      BACKGROUNDS,
    );
    expect(pickBackground(0)).toBe(BACKGROUNDS[0]);
    expect(pickBackground(1 - Number.EPSILON)).toBe(BACKGROUNDS[n - 1]);
  });

  it('has a file for every drawing', () => {
    expect(files.sort()).toEqual(
      BACKGROUNDS.map(({ file }) => `../public/landing/${file}.webp`).sort(),
    );
  });
});
