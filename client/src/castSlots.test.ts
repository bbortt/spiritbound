// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, it, expect } from 'vitest';
import { buildCastDescriptors, type CardDefRow } from './castSlots';
import { THEMES, themeOf } from './castEffects';
import { SHAPE_GEOMETRY } from './castGeometry';
import { CardType, ShapeType } from './generated/types';
import {
  verifies,
  SwTraceables,
  ConTraceables,
} from '../../src/clew/traceables/clew';

// Tags are PascalCase here because that is what the generated bindings deliver
// at runtime, whatever casing the module declares. An earlier version of this
// file invented lower-case tags, so it went on passing while the real mapping
// matched no row at all and the action bar was empty.
const ME = 1n;
const row = (
  slotIndex: number,
  cardInstanceId: bigint,
  characterId = ME,
  slotType: CardType = { tag: 'Active' },
) => ({
  characterId,
  cardInstanceId,
  slotType,
  slotIndex,
});
const DEFS: Record<number, CardDefRow> = {
  10: {
    slug: 'ember-strike',
    name: 'Ember Strike',
    baseShape: { tag: 'Cone' },
    baseCooldown: 1.2,
    mpCost: 10,
    scalingSchool: { tag: 'Physical' },
  },
  11: {
    slug: 'frost-nova',
    name: 'Frost Nova',
    baseShape: { tag: 'Circle' },
    baseCooldown: 4,
    mpCost: 25,
    scalingSchool: { tag: 'Magical' },
  },
};
const INSTANCES = new Map<bigint, number>([
  [100n, 10],
  [101n, 11],
]);
const build = (
  rows: ReturnType<typeof row>[],
  cap = 4,
  defs: Record<number, CardDefRow> = DEFS,
) =>
  buildCastDescriptors(
    ME,
    cap,
    rows,
    (i) => INSTANCES.get(i),
    (d) => defs[d],
  );

verifies(
  SwTraceables.SW_063_ONE_CAST_CONTROLLER_PER_ACTIVE_HAND_SLOT_BUILT_FROM_THE_EQUIPPED_ROWS,
  () => {
    describe('buildCastDescriptors', () => {
      it('yields one descriptor per occupied slot carrying its own definition', () => {
        const out = build([row(2, 101n), row(0, 100n)]);
        expect(out.map((d) => [d.slotIndex, d.key, d.name])).toEqual([
          [0, 'ONE', 'Ember Strike'],
          [2, 'THREE', 'Frost Nova'],
        ]);
        expect(out[0]).toMatchObject({
          cooldownMs: 1200,
          mpCost: 10,
          school: 'Physical',
          slug: 'ember-strike',
          color: THEMES.fire.color,
          range: SHAPE_GEOMETRY.cone.range,
          halfAngle: SHAPE_GEOMETRY.cone.halfAngle,
        });
        expect(out[1]).toMatchObject({
          cooldownMs: 4000,
          mpCost: 25,
          school: 'Magical',
          slug: 'frost-nova',
          color: 0xffffff, // no such card in the content file
          halfAngle: Math.PI,
        });
      });

      it('yields nothing for an empty slot', () => {
        expect(build([row(0, 100n)]).map((d) => d.slotIndex)).toEqual([0]);
      });

      it('yields no descriptor, not a placeholder, while the definition has not arrived', () => {
        expect(build([row(0, 100n)], 4, {})).toEqual([]);
        expect(build([row(0, 999n)])).toEqual([]);
      });

      it('ignores passive slots, other characters, and slots above the cap', () => {
        const out = build([
          row(0, 100n, ME, { tag: 'Passive' }),
          row(1, 100n, 2n),
          row(5, 101n),
        ]);
        expect(out).toEqual([]);
      });

      it('binds slot 9 to the zero key', () => {
        expect(build([row(9, 100n)], 10)[0].key).toBe('ZERO');
      });

      // The regression: the generated bindings deliver PascalCase tags, so a
      // mapping written against lower case silently matched nothing and no
      // card was castable. Pin both crossings against the generated enums
      // themselves, so a casing change upstream fails here rather than in a
      // playtest.
      verifies(
        ConTraceables.CON_050_CLIENT_CODE_COMPARES_ENUM_TAGS_IN_THE_CAPITALISATION_THE_GENERATED_BINDINGS_DELIVER,
        () => {
          it('reads the casing the generated bindings actually deliver', () => {
            expect(Object.keys(CardType.variants)).toContain('Active');
            expect(Object.keys(ShapeType.variants)).toEqual(
              expect.arrayContaining(['Cone', 'Line', 'Arc', 'Circle']),
            );

            const out = build([row(0, 100n)]);
            expect(out).toHaveLength(1);
            expect(out[0].shape).toBe('cone');
            expect(out[0].range).toBe(SHAPE_GEOMETRY.cone.range);
          });
        },
      );
    });
  },
);

verifies(
  SwTraceables.SW_087_A_CAST_LOOKS_LIKE_ITS_CARDS_THEME_NOT_ITS_SHAPE,
  () => {
    // The Verification Description claims a unit test asserts that a card's
    // descriptor carries the colour of its theme. The hand-slot block above
    // does assert it, but as part of a whole-descriptor match owned by another
    // spec, so this puts the claim with the spec that makes it. The colour is
    // derived from the content file rather than written as fire's hex, so a
    // retheme of Ember Strike moves the expectation instead of failing it.
    it("gives a descriptor the colour of its card's theme", () => {
      const theme = themeOf('ember-strike');
      expect(
        theme,
        'ember-strike has a theme in content/cards.json',
      ).toBeDefined();

      const [descriptor] = build([row(0, 100n)]);
      expect(descriptor.slug).toBe('ember-strike');
      expect(descriptor.color).toBe(THEMES[theme!].color);
    });
  },
);

verifies(
  SwTraceables.SW_095_A_HEAL_CAST_LANDS_ON_CHARACTERS_CLAMPS_TO_MISSING_HP_AND_STAMPS_NO_COMBAT_CLOCK,
  () => {
    describe('which door a descriptor points at', () => {
      const withKind = (kind: CardDefRow['effectKind']): CardDefRow => ({
        ...DEFS[11],
        slug: 'mend',
        name: 'Mend',
        effectKind: kind,
      });

      it('sends a heal card to the heal door', () => {
        const [descriptor] = build([row(0, 101n)], 4, {
          11: withKind({ tag: 'Heal' }),
        });
        expect(descriptor.heals).toBe(true);
      });

      it.each([
        ['damage', { tag: 'Damage' as const }],
        ['taunt', { tag: 'Taunt' as const }],
      ])('leaves a %s card on the damage door', (_label, kind) => {
        const [descriptor] = build([row(0, 101n)], 4, { 11: withKind(kind) });
        expect(descriptor.heals).toBe(false);
      });

      it('treats an unset effect kind as damage, the way the column does', () => {
        const [descriptor] = build([row(0, 101n)], 4, {
          11: withKind(undefined),
        });
        expect(descriptor.heals).toBe(false);
      });
    });
  },
);
