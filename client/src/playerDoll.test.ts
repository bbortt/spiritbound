// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, expect, it } from 'vitest';
import manifestJson from '../public/paperdoll/manifest.json?raw';
import {
  ACTION_MS,
  DollOutfit,
  DollSheetCache,
  actionAnim,
  dollPose,
  dollStack,
  facingOf,
  stepToward,
  wornItems,
  type DollManifest,
  type DollSheet,
  type DollState,
  type WornItem,
} from './playerDoll';
import type { EquippedItem } from './db';
import {
  ArchTraceables,
  SwTraceables,
  verifies,
} from '../../src/clew/traceables/clew';

const manifest: DollManifest = JSON.parse(manifestJson);
const { anims } = manifest;

const item = (slug: string, slot: WornItem['slot'], ordinal = 0): WornItem => ({
  slug,
  slot,
  ordinal,
});
const files = (...worn: WornItem[]) =>
  dollStack(worn, 'male', manifest).map((s) => s.file.replace('male/', ''));

verifies(
  SwTraceables.SW_077_DOLL_LAYERS_ARE_THE_BASE_BODY_PLUS_WORN_ITEMS_SORTED_BY_DEPTH,
  () => {
    describe('dollStack', () => {
      const naked = [
        'body.10.png',
        'shorts.20.png',
        'shirt.35.png',
        'head.100.png',
        'hair.120.png',
      ];

      it('draws an unequipped character in shirt and shorts', () => {
        expect(files()).toEqual(naked);
      });

      it('takes the shirt off under a chest item and the shorts off under a legs item', () => {
        const chest = files(item('iron-chestplate', 'Chest'));
        expect(chest).not.toContain('shirt.35.png');
        expect(chest).toContain('shorts.20.png');
        const legs = files(item('padded-breeches', 'Legs'));
        expect(legs).not.toContain('shorts.20.png');
        expect(legs).toContain('shirt.35.png');
      });

      it.each([
        ['copper-band', 'Ring', 75],
        ['chipped-stud', 'Earring', 115],
      ] as const)(
        'draws each %s on the side of its ordinal',
        (slug, slot, z) => {
          const first = files(item(slug, slot, 0));
          const second = files(item(slug, slot, 1));
          expect(first).toContain(`${slug}.0.${z}.png`);
          expect(first).not.toContain(`${slug}.1.${z}.png`);
          expect(second).toContain(`${slug}.1.${z}.png`);
        },
      );

      it('draws a weapon partly behind and partly in front of the body', () => {
        const stack = files(item('worn-dagger', 'MainHand'));
        expect(stack[0]).toBe('worn-dagger.9.png');
        expect(stack.at(-1)).toBe('worn-dagger.140.png');
      });

      it('puts a cap over the hair it shares a depth with', () => {
        const stack = files(item('leather-cap', 'Head'));
        expect(stack.slice(-2)).toEqual([
          'hair.120.png',
          'leather-cap.120.png',
        ]);
      });

      it('ignores an item it has no art for', () => {
        expect(files(item('from-a-newer-server', 'Boots'))).toEqual(naked);
      });
    });

    describe('wornItems', () => {
      const wornRow = (
        characterId: bigint,
        slotTag: string,
        slotOrdinal: number,
        itemInstanceId: bigint,
      ): EquippedItem =>
        ({
          characterId,
          itemInstanceId,
          slot: { tag: slotTag } as any,
          slotOrdinal,
        }) as EquippedItem;
      const slugs = new Map<bigint, string>([
        [1n, 'iron-chestplate'],
        [2n, 'worn-dagger'],
      ]);
      const slugOf = (itemInstanceId: bigint) => slugs.get(itemInstanceId);

      it('reads one character own rows into slug, slot and ordinal', () => {
        const rows = [
          wornRow(7n, 'Chest', 0, 1n),
          wornRow(7n, 'MainHand', 0, 2n),
          wornRow(8n, 'Legs', 0, 1n),
        ];
        expect(wornItems(7n, rows, slugOf)).toEqual([
          { slug: 'iron-chestplate', slot: 'Chest', ordinal: 0 },
          { slug: 'worn-dagger', slot: 'MainHand', ordinal: 0 },
        ]);
      });

      it('leaves out a row whose instance or definition has not arrived', () => {
        const rows = [wornRow(7n, 'Chest', 0, 1n), wornRow(7n, 'Legs', 0, 9n)];
        expect(wornItems(7n, rows, () => undefined)).toEqual([]);
        expect(wornItems(7n, rows, slugOf)).toEqual([
          { slug: 'iron-chestplate', slot: 'Chest', ordinal: 0 },
        ]);
      });
    });
  },
);

verifies(
  SwTraceables.SW_079_A_DEAD_CHARACTER_KEEPS_ITS_OUTFIT_UNTIL_THE_NEXT_LIFE,
  () => {
    describe('DollOutfit', () => {
      const armoured = [item('iron-chestplate', 'Chest')];
      const starter = [item('worn-dagger', 'MainHand')];

      /** Rows as the client's cache holds them, with one callback per change. */
      function life() {
        const outfit = new DollOutfit();
        const rows = { alive: true, worn: armoured };
        let drawn: WornItem[] = [];
        const frame = () => {
          drawn = outfit.refresh(rows.alive, () => rows.worn) ?? drawn;
          return drawn;
        };
        const change = (next: Partial<typeof rows>) => {
          Object.assign(rows, next);
          outfit.invalidate();
        };
        return { frame, change };
      }

      it.each([
        ['gear rows first', [{ worn: [] }, { alive: false }]],
        ['death first', [{ alive: false }, { worn: [] }]],
      ])('keeps the outfit through death: %s', (_order, changes) => {
        const { frame, change } = life();
        expect(frame()).toEqual(armoured);
        for (const c of changes) change(c);
        expect(frame()).toEqual(armoured);
        expect(frame()).toEqual(armoured);

        change({ alive: true, worn: starter });
        expect(frame()).toEqual(starter);
      });

      it('follows gear while alive, and rereads only when told to', () => {
        const outfit = new DollOutfit();
        expect(outfit.refresh(true, () => armoured)).toEqual(armoured);
        expect(outfit.refresh(true, () => [])).toBeUndefined();
        outfit.invalidate();
        expect(outfit.refresh(true, () => [])).toEqual([]);
      });
    });
  },
);

verifies(
  SwTraceables.SW_078_AN_ACTION_ANIMATION_OUTRANKS_WALKING_AND_FACES_THE_AIM,
  () => {
    describe('facingOf', () => {
      it.each([
        ['up', 1, -5, 0],
        ['left', -5, 1, 1],
        ['down', 1, 5, 2],
        ['right', 5, 1, 3],
        ['a diagonal, sideways', -3, 3, 1],
        ['the other diagonal, sideways', 3, -3, 3],
      ])('faces %s', (_name, dx, dy, facing) => {
        expect(facingOf(dx, dy)).toBe(facing);
      });
    });

    describe('actionAnim', () => {
      const anim = (school: 'Physical' | 'Magical', hand?: string) =>
        actionAnim(school, hand, 'male', manifest);

      it('casts magic and swings steel', () => {
        expect(anim('Magical', 'worn-dagger')).toBe('spellcast');
        expect(anim('Physical', 'worn-dagger')).toBe('slash');
      });

      it('thrusts a weapon that has no slash art', () => {
        expect(anim('Physical', 'apprentice-staff')).toBe('thrust');
      });

      it('slashes with an empty hand or a weapon it does not know', () => {
        expect(anim('Physical')).toBe('slash');
        expect(anim('Physical', 'from-a-newer-server')).toBe('slash');
      });
    });

    describe('dollPose', () => {
      const LEFT = 1;
      const DOWN = 2;
      const RIGHT = 3;
      const pose = (state: Partial<DollState>) =>
        dollPose(
          {
            now: 10_000,
            diedAt: null,
            action: null,
            moving: null,
            lastFacing: DOWN,
            ...state,
          },
          anims,
        );
      const swing = { anim: 'slash', facing: LEFT, startedAt: 10_000 } as const;
      const east = { dx: 9, dy: 0 };

      it('stands on frame 0, keeping its last facing', () => {
        expect(pose({ lastFacing: LEFT })).toEqual({
          facing: LEFT,
          row: anims.walk.row + LEFT,
          col: 0,
        });
      });

      it('walks frames 1 to 8 towards where it is going', () => {
        const cols = [0, 100, 200, 300, 400, 500, 600, 700, 800].map(
          (t) => pose({ now: t, moving: east }).col,
        );
        expect(cols).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 1]);
        expect(pose({ moving: east }).facing).toBe(RIGHT);
      });

      it('puts an action over walking, facing the aim, until it ends', () => {
        const at = (ms: number) =>
          pose({ now: 10_000 + ms, action: swing, moving: east });
        expect(at(0)).toEqual({
          facing: LEFT,
          row: anims.slash.row + LEFT,
          col: 0,
        });
        expect(at(ACTION_MS - 1).col).toBe(anims.slash.frames - 1);
        expect(at(ACTION_MS).row).toBe(anims.walk.row + RIGHT);
      });

      it('ends an action after 400 ms', () => {
        expect(ACTION_MS).toBe(400);
      });

      it('puts death over everything and stays down', () => {
        const at = (ms: number) =>
          pose({
            now: 10_000 + ms,
            diedAt: 10_000,
            action: swing,
            moving: east,
          });
        expect(at(0)).toMatchObject({ row: anims.hurt.row, col: 0 });
        expect(at(60_000)).toMatchObject({
          row: anims.hurt.row,
          col: anims.hurt.frames - 1,
        });
      });
    });
  },
);

describe('stepToward', () => {
  const SPEED = 180;
  const EAST = { x: 100, y: 0 };

  it('covers speed × seconds of the way and reports the rest of it', () => {
    const step = stepToward({ x: 0, y: 0 }, EAST, SPEED, 500);
    expect(step.x).toBeCloseTo(90);
    expect(step.y).toBe(0);
    expect(step.moving).toEqual({ dx: 100, dy: 0 });
  });

  it('lands on the destination when one step would overshoot it', () => {
    expect(stepToward({ x: 0, y: 0 }, { x: 10, y: 0 }, SPEED, 1000)).toEqual({
      x: 10,
      y: 0,
      moving: { dx: 10, dy: 0 },
    });
  });

  it('stands still once it is within the arrival radius', () => {
    expect(stepToward({ x: 97, y: 0 }, EAST, SPEED, 16)).toEqual({
      x: 97,
      y: 0,
      moving: null,
    });
  });

  it('moves along the line to a destination on both axes', () => {
    const step = stepToward({ x: 0, y: 0 }, { x: 30, y: 40 }, SPEED, 100);
    expect(step.x).toBeCloseTo(10.8);
    expect(step.y).toBeCloseTo(14.4);
    expect(step.moving).toEqual({ dx: 30, dy: 40 });
  });

  it('reaches a far destination over many frames and then stops', () => {
    const to = { x: 0, y: 300 };
    let pos = { x: 0, y: 0 };
    let moving: { dx: number; dy: number } | null = { dx: 0, dy: 300 };
    for (let frame = 0; frame < 500 && moving; frame++) {
      const step = stepToward(pos, to, SPEED, 16);
      pos = { x: step.x, y: step.y };
      moving = step.moving;
    }
    expect(moving).toBeNull();
    expect(Math.hypot(to.x - pos.x, to.y - pos.y)).toBeLessThanOrEqual(4);
  });
});

verifies(
  ArchTraceables.ARCH_017_A_DOLL_SHEET_LOADS_WHEN_FIRST_WORN_NOT_AT_STARTUP,
  () => {
    describe('DollSheetCache', () => {
      const sheet = (file: string): DollSheet => ({ file, z: 0, cell: 64 });

      it('requests a sheet once, and draws without it until it arrives', () => {
        const requests: string[] = [];
        const cache = new DollSheetCache((s) => requests.push(s.file));
        const [body, cap] = [sheet('body'), sheet('cap')];

        expect(cache.ready([body])).toEqual([]);
        expect(requests).toEqual(['body']);
        cache.markLoaded('body');

        expect(cache.ready([body, cap])).toEqual([body]);
        cache.ready([body]);
        // Still missing: either on its way or failed, neither is asked for again.
        expect(cache.ready([body, cap])).toEqual([body]);
        expect(requests).toEqual(['body', 'cap']);

        cache.markLoaded('cap');
        expect(cache.ready([body, cap])).toEqual([body, cap]);
      });
    });
  },
);
