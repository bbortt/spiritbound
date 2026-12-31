// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * Wards against a LIVE published instance: a held ward weakens a real enemy
 * hit, and changing the Hand rescales HP.
 *
 * Precondition: see death.integration.test.ts's header.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { callReducer, sqlRows, isServerUp } from './client';
import {
  cardDefIdOfSlug,
  createTestCharacter,
  farmCardOfSlug,
  latestBy,
  raiseToLevel,
  type TestCharacter,
} from './helpers';
import { loadCards } from '../../content/loader';
import { verifies, SwTraceables } from '../../src/clew/traceables/clew';

const CARDS = loadCards();
const statsOf = (slug: string) => CARDS.find((c) => c.slug === slug)!.stats!;

beforeAll(async () => {
  if (!(await isServerUp()))
    throw new Error(
      'ward suite: no SpacetimeDB instance reachable — run ' +
        '`pnpm run db:start` and `pnpm run spacetime:publish:local` first',
    );
});

async function currentHp(char: TestCharacter): Promise<number> {
  const [row] = await sqlRows(
    char.token,
    `SELECT current_hp FROM character WHERE character_id = ${char.characterId}`,
  );
  return Number(row.current_hp);
}

const equip = (char: TestCharacter, cardInstanceId: number, tag = 'passive') =>
  callReducer(char.token, 'equip_card', {
    cardInstanceId,
    slotType: { [tag]: [] },
    slotIndex: tag === 'passive' ? 0 : 1,
  });

/** The first hit of a fresh enemy is its cast: the swing waits behind it. */
async function firstHitTaken(
  char: TestCharacter,
): Promise<{ taken: number; castDamage: number }> {
  const before = await currentHp(char);
  await callReducer(char.token, 'spawn_enemy', {
    zoneId: 1,
    x: char.x,
    y: char.y,
    level: 2,
  });
  const enemy = latestBy(
    await sqlRows(
      char.token,
      `SELECT enemy_id, cast_damage FROM enemy WHERE pos_x = ${char.x} AND pos_y = ${char.y} AND alive = true`,
    ),
    'enemy_id',
  )!;
  for (let i = 0; i < 100; i++) {
    const hp = await currentHp(char);
    if (hp < before)
      return { taken: before - hp, castDamage: Number(enemy.cast_damage) };
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('firstHitTaken: the enemy never hit');
}

verifies(
  [
    SwTraceables.SW_091_AN_EQUIPPED_WARD_IS_THE_THIRD_ADDITIVE_SOURCE_OF_EFFECTIVE_STATS,
    SwTraceables.SW_028_EQUIP_CARD_ENFORCES_LEVEL_GATE_AND_HAND_SLOT_CAP_REPLACING_ONLY_THE_EXACT_SLOT,
  ] as const,
  () => {
    describe('a ward in a passive slot', () => {
      it('weakens a real enemy hit by its physicalDef, and fits no active slot', async () => {
        const char = await createTestCharacter('WardSpirit');
        const ward = await farmCardOfSlug(char, 'spirit-ward');

        await expect(equip(char, ward, 'active')).rejects.toThrow(
          /does not fit in active slots/,
        );
        await equip(char, ward);

        const { taken, castDamage } = await firstHitTaken(char);
        // The character wears only the starter dagger, which has no defence.
        expect(taken).toBe(castDamage - statsOf('spirit-ward').physicalDef!);
      }, 180_000);
    });
  },
);

verifies(
  SwTraceables.SW_003_GEAR_CHANGE_RESCALES_CURRENT_HP_MP_PROPORTIONALLY,
  () => {
    describe('a ward that raises maxHp', () => {
      it('rescales current HP on equip, unequip and sacrifice', async () => {
        const char = await createTestCharacter('LanternSpirit');
        const ward = await farmCardOfSlug(char, 'lantern-ward');
        await raiseToLevel(
          char,
          CARDS.find((c) => c.slug === 'lantern-ward')!.minLevel,
        );
        const bare = await currentHp(char); // full, from the level-up
        const warded = bare + statsOf('lantern-ward').maxHp!;

        await equip(char, ward);
        expect(await currentHp(char)).toBe(warded);

        const [slot] = await sqlRows(
          char.token,
          `SELECT equipped_card_id FROM equipped_card WHERE card_instance_id = ${ward}`,
        );
        await callReducer(char.token, 'unequip_card', {
          equippedCardId: slot.equipped_card_id,
        });
        expect(await currentHp(char)).toBe(bare);

        await equip(char, ward);
        await callReducer(char.token, 'sacrifice_card', {
          cardInstanceId: ward,
        });
        expect(await currentHp(char)).toBe(bare);
        expect(
          await sqlRows(
            char.token,
            `SELECT card_instance_id FROM card_instance WHERE card_instance_id = ${ward} AND card_def_id = ${cardDefIdOfSlug('lantern-ward')}`,
          ),
        ).toEqual([]);
      }, 180_000);
    });
  },
);
