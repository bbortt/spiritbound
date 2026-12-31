// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * Black-box integration tests for a heal cast, against a LIVE published
 * SpacetimeDB instance — same preconditions and REST client as the other
 * *.integration.test.ts files (see client.ts, and death.integration.test.ts's
 * header for the instance setup).
 *
 * The arithmetic is not what these prove: rules/combat.ts already unit-tests
 * resolveHeal and the clamp. What only a live module can show is the wiring —
 * that a second character's cast raises a first character's HP through the new
 * door, that the write stops at maxHp, that a corpse is skipped, and that a
 * card cast through the wrong door is refused whole.
 *
 * Every test mints its own wounded character; one healer, farmed and equipped
 * once, casts for all of them, so the card's own cooldown and MP pool are the
 * only shared state and beforeEach settles both before every case.
 */

import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { callReducer, sqlRows, isServerUp } from './client';
import {
  characterLevel,
  createTestCharacter,
  farmCardOfSlug,
  raiseToLevel,
  type TestCharacter,
} from './helpers';
import { resolveHeal } from '../src/rules/combat';
import { computeRaceBase } from '../src/rules/stats';
import { verifies, SwTraceables } from '../../src/clew/traceables/clew';

const HEAL_SLUG = 'mend';

/**
 * The level the healer is walked to before anything casts. A flat heal of the
 * card's own basePower would satisfy an equality the prediction also answers,
 * so the caster is put at a level where scalePower has actually moved the
 * number — the amount has to come from resolveHeal, not from the card.
 */
const HEALER_LEVEL = 5;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

beforeAll(async () => {
  if (!(await isServerUp()))
    throw new Error(
      'heal suite: no SpacetimeDB instance reachable — run ' +
        '`pnpm run db:start` and `pnpm run spacetime:publish:local` first',
    );
}, 30_000);

async function currentHp(char: TestCharacter): Promise<number> {
  const [row] = await sqlRows(
    char.token,
    `SELECT current_hp FROM character WHERE character_id = ${char.characterId}`,
  );
  return Number(row.current_hp);
}

async function currentMp(char: TestCharacter): Promise<number> {
  const [row] = await sqlRows(
    char.token,
    `SELECT current_mp FROM character WHERE character_id = ${char.characterId}`,
  );
  return Number(row.current_mp);
}

/**
 * The ceiling a fresh life heals up to. `character` carries `currentHp` but no
 * `maxHp` column — the maximum is derived from effective stats, not stored —
 * and a character that has only just started wears the starter dagger, which
 * declares no `maxHp`, so the race base is the whole of it.
 */
const CEILING = computeRaceBase(0).maxHp;

async function isAlive(char: TestCharacter): Promise<boolean> {
  const [row] = await sqlRows(
    char.token,
    `SELECT alive FROM character WHERE character_id = ${char.characterId}`,
  );
  return Boolean(row.alive);
}

/**
 * Wound a character without killing it, by having it damage itself through the
 * world-damage reducer — its own id, its own token. `apply_damage` is
 * restricted to the caller's own character, so a test that wounded one
 * character from another's identity would start failing the moment that
 * restriction lands.
 */
async function wound(char: TestCharacter, rawDamage: number): Promise<void> {
  await callReducer(char.token, 'apply_damage', {
    targetCharacterId: char.characterId,
    rawDamage,
    school: { physical: [] },
  });
}

/** A second character moved onto the healer's own tile, so the two share a zone. */
async function allyOf(healer: TestCharacter, spiritName: string) {
  const ally = await createTestCharacter(spiritName);
  await callReducer(ally.token, 'move', { x: healer.x, y: healer.y });
  return ally;
}

let healer: TestCharacter;
let healCard: { basePower: number; cooldownSeconds: number; mpCost: number };

/**
 * The healer: one fresh life, the shipped heal card farmed and equipped into
 * active slot 1 beside the starter card, walked up to HEALER_LEVEL. Farmed
 * once for the whole file — the roll is the expensive part, and the card sits
 * in one slot for every case that follows.
 */
beforeAll(async () => {
  healer = await createTestCharacter('HealCaster');
  const instanceId = await farmCardOfSlug(healer, HEAL_SLUG);
  await callReducer(healer.token, 'equip_card', {
    cardInstanceId: instanceId,
    slotType: { active: [] },
    slotIndex: 1,
  });
  await raiseToLevel(healer, HEALER_LEVEL);

  const [row] = await sqlRows(
    healer.token,
    `SELECT base_power, base_cooldown, mp_cost FROM card_definition WHERE slug = '${HEAL_SLUG}'`,
  );
  if (!row)
    throw new Error(
      `heal suite: no card_definition row for "${HEAL_SLUG}" — the module was ` +
        'published from content that does not carry the heal card',
    );
  healCard = {
    basePower: Number(row.base_power),
    cooldownSeconds: Number(row.base_cooldown),
    mpCost: Number(row.mp_cost),
  };
}, 300_000);

/**
 * Settle the two things a cast spends before every case: the card's cooldown
 * and the healer's MP. The cooldown window is the server's own and its table is
 * private, so it is waited out rather than read; MP is read, because a pool
 * short of the cost would reject the cast this case is about.
 */
beforeEach(async () => {
  await sleep(healCard.cooldownSeconds * 1000 + 300);
  const deadline = Date.now() + 60_000;
  while ((await currentMp(healer)) < healCard.mpCost) {
    if (Date.now() > deadline)
      throw new Error(
        `heal suite: the healer never recovered ${healCard.mpCost} MP`,
      );
    await sleep(1000);
  }
});

/**
 * What resolveHeal predicts for this healer, from the card's own power and the
 * level read back off the row. The healer wears only the starter dagger, which
 * declares no magicAttack and no healingBoost, so its effective heal stats are
 * the race base.
 */
async function predictedHeal(): Promise<number> {
  return resolveHeal({
    cardBasePower: healCard.basePower,
    characterLevel: await characterLevel(healer),
    healerStats: computeRaceBase(0),
  });
}

verifies(
  SwTraceables.SW_095_A_HEAL_CAST_LANDS_ON_CHARACTERS_CLAMPS_TO_MISSING_HP_AND_STAMPS_NO_COMBAT_CLOCK,
  () => {
    describe('heal_characters', () => {
      it('raises a wounded ally by exactly resolveHeal amount', async () => {
        const ally = await allyOf(healer, 'HealWounded');
        await wound(ally, 40);

        const before = await currentHp(ally);
        const expected = await predictedHeal();
        // The clamp must not be what decides this cast: the ally is missing
        // more than one cast can return, so the full amount has to land.
        expect(CEILING - before).toBeGreaterThanOrEqual(expected);

        await callReducer(healer.token, 'heal_characters', {
          handSlot: 1,
          characterIds: [ally.characterId],
        });

        expect((await currentHp(ally)) - before).toBe(expected);
      }, 180_000);

      it('never lifts a target past maxHp', async () => {
        const ally = await allyOf(healer, 'HealClamped');
        await wound(ally, 5);

        const before = await currentHp(ally);
        const expected = await predictedHeal();
        // The clamp is what decides this cast: less is missing than one cast
        // returns, so the write has to stop at the ceiling rather than land.
        expect(CEILING - before).toBeLessThan(expected);

        await callReducer(healer.token, 'heal_characters', {
          handSlot: 1,
          characterIds: [ally.characterId],
        });

        expect(await currentHp(ally)).toBe(CEILING);
      }, 180_000);

      it('does not heal a dead character', async () => {
        const ally = await allyOf(healer, 'HealFallen');
        await wound(ally, 99_999);

        expect(await isAlive(ally)).toBe(false);
        expect(await currentHp(ally)).toBe(0);

        await callReducer(healer.token, 'heal_characters', {
          handSlot: 1,
          characterIds: [ally.characterId],
        });

        expect(await currentHp(ally)).toBe(0);
        expect(await isAlive(ally)).toBe(false);
      }, 180_000);

      it('refuses a cast through the wrong door and charges nothing', async () => {
        const ally = await allyOf(healer, 'HealWrongDoor');
        await wound(ally, 40);

        const hpBefore = await currentHp(ally);
        const mpBefore = await currentMp(healer);

        await expect(
          callReducer(healer.token, 'damage_enemy', {
            handSlot: 1,
            enemyIds: [],
          }),
        ).rejects.toThrow(/heals and cannot be cast through damage_enemy/);

        await expect(
          callReducer(healer.token, 'heal_characters', {
            handSlot: 0,
            characterIds: [ally.characterId],
          }),
        ).rejects.toThrow(
          /does not heal and cannot be cast through heal_characters/,
        );

        // A charge would show as a drop of the card's MP cost; regen only ever
        // adds, so a change that is not a drop is the whole of what a refused
        // cast can leave behind.
        expect(await currentMp(healer)).toBeGreaterThanOrEqual(mpBefore);
        expect(await currentHp(ally)).toBe(hpBefore);
      }, 180_000);
    });
  },
);
