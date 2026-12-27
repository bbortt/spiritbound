// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ArchTraceables,
  verifies,
} from '../../src/clew/traceables/clew/index.ts';

const ROOT = new URL('../../', import.meta.url);
const ART = new URL('client/public/paperdoll/', ROOT);
const read = (path: string, base = ART) =>
  readFileSync(new URL(path, base), 'utf-8');

interface Piece {
  sheets: { file: string }[];
}
const bodies: Record<string, Record<string, Piece>> = JSON.parse(
  read('manifest.json'),
).bodies;
const items: { slug: string; slot: string }[] = JSON.parse(
  read('content/equipment.json', ROOT),
);

verifies(
  ArchTraceables.ARCH_016_PAPER_DOLL_ART_IS_COMMITTED_BUILD_OUTPUT_COVERING_EVERY_ITEM,
  () => {
    describe('the committed paper-doll art', () => {
      it('has bodies and items to check', () => {
        expect(Object.keys(bodies)).toEqual(['male', 'female']);
        expect(items.length).toBeGreaterThan(0);
      });

      it.each(Object.entries(bodies))(
        'covers every item on the %s body',
        (_body, pieces) => {
          const needed = items.flatMap(({ slug, slot }) =>
            slot === 'ring' || slot === 'earring'
              ? [`${slug}.0`, `${slug}.1`]
              : [slug],
          );
          const missing = needed.filter((name) => !pieces[name]?.sheets.length);
          expect(missing).toEqual([]);
        },
      );

      it('has a file behind every sheet it lists', () => {
        const sheets = Object.values(bodies)
          .flatMap((pieces) => Object.values(pieces))
          .flatMap((piece) => piece.sheets);
        expect(sheets.length).toBeGreaterThan(0);
        for (const { file } of sheets)
          expect(statSync(new URL(file, ART)).size, file).toBeGreaterThan(0);
      });

      it('credits only licences that fit the repository', () => {
        const licences = [
          ...read('CREDITS.txt').matchAll(/^ +Licence: (.+)$/gm),
        ];
        expect(licences.length).toBeGreaterThan(0);
        for (const [, licence] of licences)
          expect(licence).toMatch(/^(OGA-BY|CC0)\b/);
      });
    });
  },
);
