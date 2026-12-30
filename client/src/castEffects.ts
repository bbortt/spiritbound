// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * What a cast looks like, as plain data: which marks exist where at a given
 * moment. castEffectView.ts turns them into pixels; keeping Phaser out of here
 * is what lets a test hold the area and the limits.
 */

import cards from '../../content/cards.json';
import {
  ArchTraceables,
  ConTraceables,
  NfTraceables,
  SwTraceables,
  concerns,
  realizes,
} from '../../src/clew/traceables/clew';

export type EffectTheme = 'fire' | 'earth' | 'blade' | 'spirit' | 'sound';

export const TERRAIN_DEPTH = -2;
export const ENEMY_WARNING_DEPTH = 0.5;
/** Where everything a player's attack draws on the ground goes. */
export const ATTACK_DEPTH = realizes(
  ConTraceables.CON_052_A_CAST_EFFECT_IS_DRAWN_BENEATH_EVERY_ENEMY_WARNING,
  0.25,
);

/** When an effect reaches the cast's full range. */
export const REACH_MS = 200;
export const EFFECT_MS = 700;

/** The cast's own hit-test numbers, plus the direction it was aimed in. */
export interface CastArea {
  range: number;
  halfAngle: number;
  aim: number;
}

/** Positions are relative to the caster. */
export type Mark = { color: number; alpha: number } & (
  | { kind: 'dot'; x: number; y: number; size: number }
  | { kind: 'chip'; x: number; y: number; size: number; spin: number }
  | { kind: 'band'; radius: number; width: number; from: number; to: number }
  | { kind: 'glow'; radius: number; from: number; to: number }
  | { kind: 'streak'; angle: number; from: number; to: number; width: number }
);

/** The marks visible `t` milliseconds after the cast. */
export type Effect = (area: CastArea, t: number) => Mark[];

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const fade = (t: number, from: number, to: number) =>
  1 - clamp01((t - from) / (to - from));

/** Repeatable scatter in 0..1, so an effect is a function of its arguments. */
const scatter = (i: number, salt: number) => {
  const n = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return n - Math.floor(n);
};
/** Spreads marks evenly over -1..1 across the area's width. */
const across = (i: number) => ((i * 0.618034) % 1) * 2 - 1;
/** Every third mark goes to the edge; the rest fill the area. */
const reachOf = (i: number) => (i % 3 === 0 ? 1 : 0.25 + 0.7 * scatter(i, 1));

/**
 * Puts a round mark at `u` (0..1 of the range) and `v` (-1..1 of the width),
 * shrinking it where the area is too narrow and pulling it in at the edges.
 */
function place(area: CastArea, u: number, v: number, wanted: number) {
  const { range, halfAngle, aim } = area;
  const rho = Math.min(u * range, range - wanted);
  if (rho <= 0) return { x: 0, y: 0, size: 0 };
  const size = Math.min(
    wanted,
    rho * Math.sin(Math.min(halfAngle, Math.PI / 2)),
  );
  const inset = halfAngle >= Math.PI ? 0 : Math.asin(size / rho);
  const angle = aim + v * (halfAngle - inset);
  return { x: Math.cos(angle) * rho, y: Math.sin(angle) * rho, size };
}

const sides = ({ aim, halfAngle }: CastArea) => ({
  from: aim - halfAngle,
  to: aim + halfAngle,
});
const indices = (n: number) => Array.from({ length: n }, (_, i) => i);

const FIRE = [0xff7a1a, 0xffb347, 0xffe08a];
const fire: Effect = (area, t) => {
  const front = clamp01(t / REACH_MS);
  return [
    ...[1, 0.75, 0.5].map((share): Mark => ({
      kind: 'glow',
      radius: front * area.range * share,
      ...sides(area),
      color: FIRE[0],
      alpha: 0.14 * fade(t, 120, 620),
    })),
    ...indices(40).map((i): Mark => {
      const reach = reachOf(i);
      const life = fade(t, reach * REACH_MS, 420 + 260 * scatter(i, 2));
      const sway = 0.05 * Math.sin(t / 70 + i);
      return {
        kind: 'dot',
        ...place(
          area,
          Math.min(front, reach),
          across(i) * 0.95 + sway,
          (3 + 4 * scatter(i, 3)) * life,
        ),
        color: FIRE[i % 3],
        alpha: life,
      };
    }),
  ];
};

const DUST = [0xc2a67c, 0xa08a6c, 0xd4bd94];
const STONE = [0x4a4038, 0x6b5d4e, 0x382f29];
const earth: Effect = (area, t) => {
  const front = clamp01(t / REACH_MS);
  return [
    ...indices(26).map((i): Mark => {
      const reach = reachOf(i);
      const arrived = reach * REACH_MS;
      const grown = clamp01((t - arrived) / 400);
      return {
        kind: 'dot',
        ...place(area, reach, across(i), 16 + 20 * grown),
        color: DUST[i % 3],
        alpha: t < arrived ? 0 : 0.6 * fade(t, arrived + 120, 700),
      };
    }),
    ...indices(20).map((i): Mark => {
      const reach = reachOf(i + 1);
      return {
        kind: 'chip',
        ...place(
          area,
          Math.min(front, reach),
          across(i + 7),
          7 + 6 * scatter(i, 4),
        ),
        spin: i + Math.min(t, reach * REACH_MS) / 40,
        color: STONE[i % 3],
        alpha: fade(t, 380, 680),
      };
    }),
  ];
};

const blade: Effect = (area, t) => {
  const front = clamp01(t / REACH_MS) * area.range;
  const life = fade(t, 180, 420);
  return [
    ...indices(7).map((i): Mark => {
      const width = Math.min(10 - i, front * 0.1);
      const spread = area.halfAngle * (1 - 0.06 * i);
      return {
        kind: 'band',
        radius: front * (1 - 0.045 * i) - width / 2,
        width,
        from: area.aim - spread,
        to: area.aim + spread,
        color: i === 0 ? 0xffffff : 0xdfe8f0,
        alpha: (0.95 - 0.12 * i) * life,
      };
    }),
    ...indices(5).map((i): Mark => {
      const from = front * 0.35;
      const edge = Math.sin(Math.min(area.halfAngle * 0.4, Math.PI / 2));
      return {
        kind: 'streak',
        angle: area.aim + area.halfAngle * 0.3 * (i - 2),
        from,
        to: front * 0.95,
        width: Math.min(4, from * edge),
        color: 0xdfe8f0,
        alpha: 0.5 * life,
      };
    }),
  ];
};

const spirit: Effect = (area, t) => {
  const front = clamp01(t / REACH_MS);
  return [
    ...[1, 0.6].map((share): Mark => ({
      kind: 'glow',
      radius: front * area.range * share,
      ...sides(area),
      color: 0x8fd0ff,
      alpha: 0.12 * fade(t, 150, 650),
    })),
    // Halo and core share a path, so each wisp reads as one soft light.
    ...indices(36).map((n): Mark => {
      const i = n >> 1;
      const core = n % 2 === 1;
      const reach = reachOf(i);
      const drift = 0.12 * clamp01((t - reach * REACH_MS) / 500);
      const sway = 0.1 * Math.sin(t / 110 + i * 2);
      return {
        kind: 'dot',
        ...place(
          area,
          Math.min(front, reach) - drift,
          Math.max(-1, Math.min(1, across(i) * 0.9 + sway)),
          core ? 4 : 13,
        ),
        color: core ? 0xf2faff : 0x8fd0ff,
        alpha: (core ? 0.95 : 0.3) * fade(t, 280, 690),
      };
    }),
  ];
};

const sound: Effect = (area, t) =>
  indices(5).map((i): Mark => {
    const since = t - i * 80;
    const width = 5 - 0.6 * i;
    return {
      kind: 'band',
      radius: Math.max(0, clamp01(since / REACH_MS) * area.range - width / 2),
      width,
      ...sides(area),
      color: 0xf0dc8c,
      alpha: since <= 0 ? 0 : (1 - 0.15 * i) * fade(since, 150, 380),
    };
  });

/** `color` also tints the hand slot, the aim, the outline and the hit flash. */
export const THEMES = realizes(
  [
    SwTraceables.SW_087_A_CAST_LOOKS_LIKE_ITS_CARDS_THEME_NOT_ITS_SHAPE,
    ConTraceables.CON_051_A_CAST_EFFECT_SHOWS_EXACTLY_THE_AREA_THE_CAST_HITS,
    NfTraceables.NF_001_A_CAST_EFFECT_IS_BOUNDED_TO_48_MARKS_AND_700_MILLISECONDS,
  ],
  {
    fire: { color: 0xff8c2e, effect: fire, shakes: false },
    earth: { color: 0xb08a5b, effect: earth, shakes: true },
    blade: { color: 0xdfe8f0, effect: blade, shakes: false },
    spirit: { color: 0x8fd0ff, effect: spirit, shakes: false },
    sound: { color: 0xf0dc8c, effect: sound, shakes: false },
  } satisfies Record<
    EffectTheme,
    { color: number; effect: Effect; shakes: boolean }
  >,
);

const FALLBACK_COLOR = 0xffffff;

const THEME_OF = new Map<string, EffectTheme>();
for (const card of cards)
  if (card.theme) THEME_OF.set(card.slug, card.theme as EffectTheme);

/** Undefined for a card this build does not know. */
export const themeOf = realizes(
  ArchTraceables.ARCH_018_THE_CLIENT_READS_EFFECT_THEMES_FROM_THE_CONTENT_FILE_NOT_A_COLUMN,
  function themeOf(slug: string): EffectTheme | undefined {
    return THEME_OF.get(slug);
  },
);

export function cardColor(slug: string): number {
  const theme = themeOf(slug);
  return theme ? THEMES[theme].color : FALLBACK_COLOR;
}

/** Built from the theme's effect, so a card can add to it or leave it out. */
export type OwnEffects = Record<string, (themeEffect: Effect) => Effect>;

const CARD_EFFECTS: OwnEffects = {};

export const effectOf = realizes(
  SwTraceables.SW_088_A_CARDS_OWN_EFFECT_REPLACES_OR_EXTENDS_ITS_THEMES,
  function effectOf(
    slug: string,
    own: OwnEffects = CARD_EFFECTS,
  ): Effect | undefined {
    const theme = themeOf(slug);
    if (!theme) return undefined;
    const themeEffect = THEMES[theme].effect;
    return own[slug]?.(themeEffect) ?? themeEffect;
  },
);

/** How long after the cast its effect gets to something `distance` away. */
export const impactDelayMs = concerns(
  SwTraceables.SW_089_A_HIT_IS_SHOWN_WHEN_THE_EFFECT_REACHES_THE_ENEMY_WITHIN_200_MILLISECONDS,
  (distance: number, range: number) => REACH_MS * clamp01(distance / range),
);
