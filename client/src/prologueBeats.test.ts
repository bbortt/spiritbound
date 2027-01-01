// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, it, expect } from 'vitest';
// `?raw` rather than node:fs: this package is browser-only and has no node
// types, and vite's own declaration covers the import.
import POEM from '../../docs/PROLOGUE.md?raw';
import {
  PROLOGUE_BEATS,
  VERSE_WASH,
  VOICE_COLOR,
  type Beat,
} from './prologueBeats';
import {
  verifies,
  ArchTraceables,
  SwTraceables,
} from '../../src/clew/traceables/clew';

verifies(
  ArchTraceables.ARCH_014_THE_VERSE_LIVES_IN_THE_DOCUMENT_AND_THE_MANIFEST_IS_TESTED_AGAINST_IT,
  () => {
    describe('the beat manifest does not drift from the poem', () => {
      it('reads a non-empty document', () => {
        // Without this the line assertions below would pass vacuously against
        // an empty haystack if the file were ever moved or renamed.
        expect(POEM.length).toBeGreaterThan(1000);
      });

      it.each(
        PROLOGUE_BEATS.flatMap((beat, i) =>
          beat.lines.map((line) => ({
            i,
            plate: beat.plate ?? 'black card',
            line,
          })),
        ),
      )('beat $i ($plate): $line', ({ line }) => {
        expect(POEM).toContain(line);
      });
    });
  },
);

verifies(
  SwTraceables.SW_076_THE_PROLOGUE_TEACHES_THE_CONTROLS_BEFORE_A_CHARACTERS_FIRST_LIFE,
  () => {
    describe('the controls beat teaches the controls before the first life', () => {
      /** Identified by its last line, so rewording the other three keeps the test. */
      const isControlsBeat = (beat: Beat) =>
        beat.lines.some((line) => line.includes('press F to take it'));

      const controlsIndex = PROLOGUE_BEATS.findIndex(isControlsBeat);

      it('is present in the beat list, exactly once', () => {
        // A single beat, because the ordering below reads one index: a second
        // copy would sit further down and satisfy nothing.
        expect(PROLOGUE_BEATS.filter(isControlsBeat)).toHaveLength(1);
        expect(controlsIndex).toBeGreaterThanOrEqual(0);
      });

      it('carries the whole explainer: move, swing, what the red circle is, drops', () => {
        const said = PROLOGUE_BEATS[controlsIndex].lines.join('\n');
        expect(said).toMatch(/click the ground/i);
        expect(said).toMatch(/right-click/i);
        expect(said).toMatch(/enemies/i);
        expect(said).toMatch(/press F/i);
      });

      it('runs before any beat that assumes the player has fought', () => {
        const after = PROLOGUE_BEATS.slice(controlsIndex + 1);

        // The vocabulary a beat would have to use to presume a fight — the
        // words the reactive hints need once the player has met a mob.
        const assumesAFight = (beat: Beat) =>
          beat.lines.some((line) =>
            ['your wounds', 'Ember Strike', 'aggro', 'you died'].some(
              (marker) => line.includes(marker),
            ),
          );

        expect(after.filter(assumesAFight)).toEqual([]);
        // Why that is true today: everything after the controls beat is a
        // silent image, so nothing can presume a fight the player has not
        // had. Appending a spoken beat after them fails here first.
        expect(after.flatMap((beat) => beat.lines)).toEqual([]);
      });
    });
  },
);

verifies(
  SwTraceables.SW_099_THE_PROLOGUES_VERSE_IS_READABLE_ON_EVERY_PLATE,
  () => {
    const channels = (rgb: number) => [rgb >> 16, (rgb >> 8) & 255, rgb & 255];
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) =>
        v / 255 <= 0.04045
          ? v / 255 / 12.92
          : ((v / 255 + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };

    it.each(Object.entries(VOICE_COLOR))(
      'the %s voice is readable on a white plate',
      (_voice, color) => {
        const washed = channels(VERSE_WASH.color).map(
          (v) => v * VERSE_WASH.alpha + 255 * (1 - VERSE_WASH.alpha),
        );
        const text = luminance(channels(parseInt(color.slice(1), 16)));
        expect((text + 0.05) / (luminance(washed) + 0.05)).toBeGreaterThan(4.5);
      },
    );
  },
);
