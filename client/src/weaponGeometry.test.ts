// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, it, expect } from 'vitest';
import {
  basicAttackGeometry,
  findMainHandDef,
  BARE_HANDED_RANGE,
  type EquippedItemRow,
} from './weaponGeometry';
import { SHAPE_GEOMETRY, shapeHitsCircle } from './castGeometry';
import { EquipSlot, ShapeType } from './generated/types';
import equipment from '../../content/equipment.json';
import { verifies, SwTraceables } from '../../src/clew/traceables/clew';

const R = 24;
const DEG = Math.PI / 180;

// Tags read PascalCase throughout this file because that is what the generated
// bindings deliver at runtime, whatever casing the module declares. The content
// file spells them lower case, so a weapon built from it is translated here; the
// cast is safe because the shape every shipped weapon names is pinned against
// the generated enum below.
const pascal = (s: string) =>
  (s[0].toUpperCase() + s.slice(1)) as ShapeType['tag'];
const weapon = (slug: string) => {
  const w = equipment.find((i) => i.slug === slug)!;
  return {
    geometryShape: { tag: pascal(w.geometryShape!) },
    geometryRange: w.geometryRange!,
    geometryWidth: w.geometryWidth!,
  };
};

verifies(
  SwTraceables.SW_008_BARE_WEAPON_SWING_SUBSTITUTES_WEAPON_STATS_FOR_A_CARD,
  () => {
    describe('basicAttackGeometry', () => {
      it('gives each shipped weapon its own shape and reach, with the angle from the shape table', () => {
        const cases: [string, string, number, number][] = [
          ['worn-dagger', 'cone', 120, 30 * DEG],
          ['notched-falchion', 'arc', 140, 75 * DEG],
          ['apprentice-staff', 'circle', 280, Math.PI],
          ['whisperwood-wand', 'line', 320, 10 * DEG],
        ];
        for (const [slug, shape, range, halfAngle] of cases) {
          const g = basicAttackGeometry(weapon(slug));
          expect(g.shape).toBe(shape);
          expect(g.range).toBe(range);
          expect(g.halfAngle).toBeCloseTo(halfAngle, 10);
        }
      });

      it('falls back to the bare-handed cone at 150 with nothing equipped', () => {
        const g = basicAttackGeometry(undefined);
        expect(g).toEqual({
          shape: 'cone',
          range: BARE_HANDED_RANGE,
          halfAngle: SHAPE_GEOMETRY.cone.halfAngle,
        });
        expect(BARE_HANDED_RANGE).toBe(150);
      });

      it('does not read geometryWidth', () => {
        const base = weapon('worn-dagger');
        const narrow = Object.assign({}, base, { geometryWidth: 0.1 });
        const wide = Object.assign({}, base, { geometryWidth: 9 });
        expect(basicAttackGeometry(narrow)).toEqual(basicAttackGeometry(wide));
      });

      // A shape the table does not know is no longer reachable: `WeaponDefRow`
      // takes the generated `ShapeType`, and the crossing in `CAST_SHAPE_OF` is
      // exhaustive over its tags, so an unmapped variant is a compile error.
      // What is still worth pinning is that the content file and the bindings
      // agree on the four, in both casings.
      it('every shipped main-hand weapon names a shape the generated bindings declare', () => {
        const declared = Object.keys(ShapeType.variants);
        expect(declared).toEqual(
          expect.arrayContaining(['Cone', 'Line', 'Arc', 'Circle']),
        );
        for (const w of equipment.filter((i) => i.slot === 'main_hand'))
          expect(declared).toContain(pascal(w.geometryShape!));
      });
    });

    describe('hit confirmation with the weapon geometry', () => {
      const hits = (slug: string, ex: number, ey: number) => {
        const g = basicAttackGeometry(weapon(slug));
        return shapeHitsCircle(g.shape, ex, ey, 0, 0, 1, 0, R, g.range);
      };

      it('reaches a target just inside the weapon range and not one just past it', () => {
        for (const slug of [
          'worn-dagger',
          'notched-falchion',
          'apprentice-staff',
          'whisperwood-wand',
        ]) {
          const range = basicAttackGeometry(weapon(slug)).range;
          expect(hits(slug, range - 1, 0)).toBe(true);
          expect(hits(slug, range + R + 1, 0)).toBe(false);
        }
      });

      it('the dagger no longer reaches what the old 280 range did', () => {
        expect(hits('worn-dagger', 250, 0)).toBe(false);
        expect(hits('whisperwood-wand', 250, 0)).toBe(true);
      });

      it('the staff connects on every bearing and the dagger does not', () => {
        for (let i = 0; i < 2000; i++) {
          const a = (i / 2000) * 2 * Math.PI;
          expect(
            hits('apprentice-staff', Math.cos(a) * 100, Math.sin(a) * 100),
          ).toBe(true);
        }
        expect(hits('worn-dagger', -100, 0)).toBe(false);
      });

      it('the wand is narrower than the dagger and the falchion wider', () => {
        // 60 units off-axis at 100 ahead: ~31° — outside a 10° line, inside a 75° arc.
        expect(hits('whisperwood-wand', 100, 60)).toBe(false);
        expect(hits('notched-falchion', 100, 60)).toBe(true);
      });

      it('a bare-handed swing reaches 150 as a cone', () => {
        const g = basicAttackGeometry(undefined);
        const at = (x: number, y: number) =>
          shapeHitsCircle(g.shape, x, y, 0, 0, 1, 0, R, g.range);
        expect(at(149, 0)).toBe(true);
        expect(at(150 + R + 1, 0)).toBe(false);
      });

      it('an overridden range does not change a call that omits it', () => {
        expect(shapeHitsCircle('cone', 300, 0, 0, 0, 1, 0, R)).toBe(true);
        expect(shapeHitsCircle('cone', 300, 0, 0, 0, 1, 0, R, 120)).toBe(false);
      });
    });

    describe('findMainHandDef', () => {
      const ME = 1n;
      const row = (
        itemInstanceId: bigint,
        slot: EquipSlot['tag'],
        characterId = ME,
      ): EquippedItemRow => ({
        characterId,
        itemInstanceId,
        slot: { tag: slot },
      });
      const inst = new Map<bigint, bigint>([
        [10n, 100n],
        [11n, 101n],
      ]);
      const defs = new Map<bigint, string>([
        [100n, 'dagger'],
        [101n, 'cap'],
      ]);
      const find = (rows: EquippedItemRow[]) =>
        findMainHandDef(
          ME,
          rows,
          (id) => inst.get(id),
          (id) => defs.get(id),
        );

      // The spelling the lookup matches is the bindings', not the module's:
      // the server declares this variant `main_hand` and the generated enum
      // delivers `MainHand`, so pin the comparison against the enum itself.
      it('picks the main-hand row, in the casing the bindings deliver', () => {
        expect(Object.keys(EquipSlot.variants)).toContain('MainHand');
        expect(find([row(11n, 'Head'), row(10n, 'MainHand')])).toBe('dagger');
      });

      it('is undefined bare-handed, for another character, or before the rows arrive', () => {
        expect(find([row(11n, 'Head')])).toBeUndefined();
        expect(find([row(10n, 'MainHand', 2n)])).toBeUndefined();
        expect(find([row(99n, 'MainHand')])).toBeUndefined();
        expect(find([row(10n, 'MainHand')])).toBe('dagger');
        // The definition row has not arrived yet. Restored, because `defs` is
        // shared with every other case in this block.
        defs.delete(100n);
        expect(find([row(10n, 'MainHand')])).toBeUndefined();
        defs.set(100n, 'dagger');
      });
    });
  },
);
