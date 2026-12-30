// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, expect, it } from 'vitest';
import cards from '../../content/cards.json';
import {
  ArchTraceables,
  ConTraceables,
  NfTraceables,
  SwTraceables,
  verifies,
} from '../../src/clew/traceables/clew';
import {
  ATTACK_DEPTH,
  EFFECT_MS,
  ENEMY_WARNING_DEPTH,
  REACH_MS,
  TERRAIN_DEPTH,
  THEMES,
  cardColor,
  effectOf,
  impactDelayMs,
  themeOf,
  type CastArea,
  type EffectTheme,
  type Mark,
} from './castEffects';
import { SHAPE_GEOMETRY, type CastShape } from './castGeometry';
import CardDefinitionRow from './generated/card_definition_table';

const themes = Object.keys(THEMES) as EffectTheme[];
const shapes = Object.keys(SHAPE_GEOMETRY) as CastShape[];
const every = themes.flatMap((theme) =>
  shapes.map((shape) => [theme, shape] as const),
);
const areaOf = (shape: CastShape, aim = 0): CastArea => ({
  range: SHAPE_GEOMETRY[shape].range,
  halfAngle: SHAPE_GEOMETRY[shape].halfAngle ?? Math.PI,
  aim,
});
const visible = (theme: EffectTheme, area: CastArea, t: number) =>
  THEMES[theme].effect(area, t).filter((mark) => mark.alpha > 0);
const moments = Array.from({ length: 71 }, (_, i) => i * 10);
/** Every card the game can actually cast, read the way the game reads it. */
const activeSlugs = cards
  .filter((card) => card.type === 'active')
  .map((card) => card.slug);

const EPS = 1e-6;
/** The points of a mark that stick out furthest, its own size included. */
function rim(mark: Mark): [number, number][] {
  const polar = (r: number, a: number): [number, number] => [
    r * Math.cos(a),
    r * Math.sin(a),
  ];
  switch (mark.kind) {
    case 'dot':
    case 'chip':
      return Array.from({ length: 24 }, (_, i) => {
        const [x, y] = polar(mark.size, (i / 24) * 2 * Math.PI);
        return [mark.x + x, mark.y + y];
      });
    case 'glow':
      return [polar(mark.radius, mark.from), polar(mark.radius, mark.to)];
    case 'band':
      return [mark.from, mark.to].flatMap((a) => [
        polar(mark.radius + mark.width / 2, a),
        polar(Math.max(0, mark.radius - mark.width / 2), a),
      ]);
    case 'streak':
      return [mark.from, mark.to].flatMap((r) =>
        [-1, 1].map((side): [number, number] => {
          const [x, y] = polar(r, mark.angle);
          const [ox, oy] = polar(
            (side * mark.width) / 2,
            mark.angle + Math.PI / 2,
          );
          return [x + ox, y + oy];
        }),
      );
  }
}
function isInside([x, y]: [number, number], area: CastArea) {
  const r = Math.hypot(x, y);
  if (r > area.range + EPS) return false;
  if (r < EPS) return true;
  const off = Math.atan2(y, x) - area.aim;
  const turn = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
  return turn <= area.halfAngle + EPS;
}

verifies(
  ConTraceables.CON_051_A_CAST_EFFECT_SHOWS_EXACTLY_THE_AREA_THE_CAST_HITS,
  () => {
    describe('effect area', () => {
      it.each(every)('%s stays inside a %s', (theme, shape) => {
        for (const aim of [0, 1, 2.5, -3])
          for (const t of moments) {
            const area = areaOf(shape, aim);
            const outside = visible(theme, area, t).filter(
              (mark) => !rim(mark).every((point) => isInside(point, area)),
            );
            expect(outside, `aim ${aim}, ${t} ms`).toEqual([]);
          }
      });

      it.each(every)('%s reaches the edge of a %s in time', (theme, shape) => {
        const area = areaOf(shape);
        const reach = visible(theme, area, REACH_MS)
          .flatMap(rim)
          .map(([x, y]) => Math.hypot(x, y));
        expect(Math.max(...reach)).toBeGreaterThanOrEqual(0.9 * area.range);
      });

      // A guard, not coverage. The cases above read THEMES directly, but the
      // game draws through effectOf(slug), which may substitute a card's own
      // effect, and the spec binds both alike. CARD_EFFECTS is empty, so today
      // every slug resolves to the theme function already checked above and
      // this adds no signal; its job is to be in place the day a card gets its
      // own effect, rather than to be remembered then.
      it.each(activeSlugs)('%s stays inside its area as played', (slug) => {
        const effect = effectOf(slug);
        for (const shape of shapes)
          for (const t of moments) {
            const area = areaOf(shape);
            const outside = effect!(area, t)
              .filter((mark) => mark.alpha > 0)
              .filter(
                (mark) => !rim(mark).every((point) => isInside(point, area)),
              );
            expect(outside, `${slug}, ${t} ms`).toEqual([]);
          }
      });
    });
  },
);

verifies(
  NfTraceables.NF_001_A_CAST_EFFECT_IS_BOUNDED_TO_48_MARKS_AND_700_MILLISECONDS,
  () => {
    it.each(every)('%s in a %s stays within its limits', (theme, shape) => {
      expect(EFFECT_MS).toBeLessThanOrEqual(700);
      for (const t of moments)
        expect(
          THEMES[theme].effect(areaOf(shape), t).length,
        ).toBeLessThanOrEqual(48);
      expect(visible(theme, areaOf(shape), EFFECT_MS)).toEqual([]);
    });

    // Same guard as the area case in the block above, for the same reason: the
    // spec binds a card's own effect to these numbers, and reading THEMES
    // never reaches one. Vacuous while CARD_EFFECTS is empty.
    it.each(activeSlugs)('%s stays within its limits as played', (slug) => {
      const effect = effectOf(slug);
      for (const shape of shapes) {
        const area = areaOf(shape);
        for (const t of moments)
          expect(
            effect!(area, t).length,
            `${slug} at ${t} ms`,
          ).toBeLessThanOrEqual(48);
        expect(
          effect!(area, EFFECT_MS).filter((mark) => mark.alpha > 0),
          slug,
        ).toEqual([]);
      }
    });
  },
);

verifies(
  ConTraceables.CON_052_A_CAST_EFFECT_IS_DRAWN_BENEATH_EVERY_ENEMY_WARNING,
  () => {
    it('draws attacks above the terrain and beneath enemy warnings', () => {
      expect(ATTACK_DEPTH).toBeGreaterThan(TERRAIN_DEPTH);
      expect(ATTACK_DEPTH).toBeLessThan(ENEMY_WARNING_DEPTH);
    });
  },
);

verifies(
  SwTraceables.SW_087_A_CAST_LOOKS_LIKE_ITS_CARDS_THEME_NOT_ITS_SHAPE,
  () => {
    describe('card colour', () => {
      it('gives each theme its own colour', () => {
        const colors = themes.map((theme) => THEMES[theme].color);
        expect(new Set(colors).size).toBe(5);
      });

      it('follows the theme for cards that share a shape', () => {
        expect(cardColor('hearth-ring')).toBe(THEMES.fire.color);
        expect(cardColor('ashward-circle')).toBe(THEMES.earth.color);
        expect(cardColor('hollow-bell')).toBe(THEMES.sound.color);
      });

      it('falls back to white and no effect for an unknown card', () => {
        expect(cardColor('not-a-card')).toBe(0xffffff);
        expect(effectOf('not-a-card')).toBeUndefined();
      });
    });
  },
);

verifies(
  ArchTraceables.ARCH_018_THE_CLIENT_READS_EFFECT_THEMES_FROM_THE_CONTENT_FILE_NOT_A_COLUMN,
  () => {
    it('finds the theme of every active card without a database column', () => {
      for (const card of cards.filter((c) => c.type === 'active'))
        expect(themes, card.slug).toContain(themeOf(card.slug));
      const columns = Object.keys(CardDefinitionRow.row);
      expect(columns).toContain('slug');
      expect(columns).not.toContain('theme');
    });
  },
);

verifies(
  SwTraceables.SW_088_A_CARDS_OWN_EFFECT_REPLACES_OR_EXTENDS_ITS_THEMES,
  () => {
    describe('effectOf', () => {
      const area = areaOf('circle');
      const extra: Mark = {
        kind: 'dot',
        x: 0,
        y: 0,
        size: 1,
        color: 1,
        alpha: 1,
      };

      it("plays the theme's effect for a card without its own", () => {
        const own = { 'hollow-bell': () => () => [extra] };
        expect(effectOf('hearth-ring', own)).toBe(THEMES.fire.effect);
      });

      it("replaces the theme's effect", () => {
        const own = { 'hearth-ring': () => () => [extra] };
        expect(effectOf('hearth-ring', own)!(area, 100)).toEqual([extra]);
      });

      it("extends the theme's effect", () => {
        const own = {
          'hearth-ring':
            (theme: typeof THEMES.fire.effect) => (a: CastArea, t: number) => [
              ...theme(a, t),
              extra,
            ],
        };
        expect(effectOf('hearth-ring', own)!(area, 100)).toEqual([
          ...THEMES.fire.effect(area, 100),
          extra,
        ]);
      });
    });
  },
);

verifies(
  SwTraceables.SW_089_A_HIT_IS_SHOWN_WHEN_THE_EFFECT_REACHES_THE_ENEMY_WITHIN_200_MILLISECONDS,
  () => {
    it('delays an impact by distance, never beyond 200 ms', () => {
      expect(impactDelayMs(0, 320)).toBe(0);
      expect(impactDelayMs(160, 320)).toBe(100);
      expect(impactDelayMs(320, 320)).toBe(200);
      expect(impactDelayMs(340, 320)).toBe(200);
    });
  },
);
