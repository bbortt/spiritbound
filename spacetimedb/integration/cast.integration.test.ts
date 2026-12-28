// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * Black-box integration tests for casting from a hand slot, against a LIVE
 * published SpacetimeDB instance — same preconditions and REST client as the
 * other *.integration.test.ts files (see client.ts).
 *
 * The slot walk is three `ctx.db` reads and is deliberately not mocked
 * (005-testing-contract §0), so its branches are covered here end to end.
 * Every test uses its own character in its own sector and its own enemy.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { callReducer, sqlRows, isServerUp } from './client';
import {
  createTestCharacter,
  characterMarks,
  farmCardOfSlug,
  findEquippedCardInstanceId,
  killOneEnemy,
  latestBy,
  SWINGS_PER_KILL,
  type TestCharacter,
} from './helpers';
import configJson from '../../content/config.json';
import {
  verifies,
  SwTraceables,
  ConTraceables,
} from '../../src/clew/traceables/clew';

beforeAll(async () => {
  if (!(await isServerUp()))
    throw new Error(
      'No SpacetimeDB instance reachable — run `pnpm run db:start` then ' +
        '`pnpm run spacetime:publish:local` first (see CLAUDE.md).',
    );
}, 30_000);

/** A fresh enemy on the character's own tile; returns its id. */
async function spawnEnemyAt(char: TestCharacter): Promise<number> {
  await callReducer(char.token, 'spawn_enemy', {
    zoneId: 1,
    x: char.x,
    y: char.y,
    level: 2,
  });
  const enemy = latestBy(
    await sqlRows(
      char.token,
      `SELECT enemy_id FROM enemy WHERE pos_x = ${char.x} AND pos_y = ${char.y} AND alive = true`,
    ),
    'enemy_id',
  );
  if (!enemy) throw new Error('spawnEnemyAt: no enemy spawned');
  return enemy.enemy_id;
}

/**
 * The SQL endpoint encodes an option as `[tag, value]`: `0` is `some`, `1` is
 * `none`. Reading it as a plain value would compare the pair against the id
 * inside it.
 */
function optionValue(raw: any): any {
  if (raw === null || raw === undefined) return null;
  return Array.isArray(raw) ? (raw[0] === 0 ? raw[1] : null) : raw;
}

async function enemyHp(char: TestCharacter, enemyId: number): Promise<number> {
  const [row] = await sqlRows(
    char.token,
    `SELECT current_hp FROM enemy WHERE enemy_id = ${enemyId}`,
  );
  return row.current_hp;
}

/**
 * One character's standing on one enemy — `0` when it holds no row there yet,
 * which is the figure a taunt's own maximum reads for a caster that has never
 * touched this enemy.
 */
async function threatOf(char: TestCharacter, enemyId: number): Promise<number> {
  const [row] = await sqlRows(
    char.token,
    `SELECT threat FROM enemy_threat WHERE enemy_id = ${enemyId} AND character_id = ${char.characterId}`,
  );
  return row ? Number(row.threat) : 0;
}

/** Every rejection must be the reducer's own SenderError, not a module panic. */
const REJECTED = /outside the active hand|Nothing equipped/;

verifies(SwTraceables.SW_065_A_KILL_THAT_PAYS_XP_ALSO_PAYS_MARKS, () => {
  describe('marks drop with the kill', () => {
    it('a kill that pays XP pays currency.marksPerKill to the killer', async () => {
      const char = await createTestCharacter('MarksSpirit');
      const before = await characterMarks(char);
      expect(before, 'a first life starts with nothing').toBe(0);

      const enemyId = await killOneEnemy(char);

      const [enemy] = await sqlRows(
        char.token,
        `SELECT alive FROM enemy WHERE enemy_id = ${enemyId}`,
      );
      expect(enemy?.alive, 'the kill must actually have happened').toBe(false);

      const after = await characterMarks(char);
      expect(after - before).toBe(configJson.currency.marksPerKill);
    }, 60_000);
  });
});

verifies(
  SwTraceables.SW_062_DAMAGE_ENEMY_IDENTIFIES_THE_CARD_BY_THE_CALLERS_OWN_HAND_SLOT,
  () => {
    describe('damageEnemy identifies the card by hand slot', () => {
      it('a cast from the equipped slot lowers the enemy HP', async () => {
        const char = await createTestCharacter('CastSpirit');
        const enemyId = await spawnEnemyAt(char);
        const before = await enemyHp(char, enemyId);

        await callReducer(char.token, 'damage_enemy', {
          handSlot: 0,
          enemyIds: [enemyId],
        });

        expect(await enemyHp(char, enemyId)).toBeLessThan(before);
      }, 30_000);

      it('a bare swing, slot -1, still lowers the enemy HP', async () => {
        const char = await createTestCharacter('SwingSpirit');
        const enemyId = await spawnEnemyAt(char);
        const before = await enemyHp(char, enemyId);

        await callReducer(char.token, 'damage_enemy', {
          handSlot: -1,
          enemyIds: [enemyId],
        });

        expect(await enemyHp(char, enemyId)).toBeLessThan(before);
      }, 30_000);

      it('no argument can name a card definition any more', async () => {
        const char = await createTestCharacter('ForgerSpirit');
        const enemyId = await spawnEnemyAt(char);
        const before = await enemyHp(char, enemyId);

        await expect(
          callReducer(char.token, 'damage_enemy', {
            enemyIds: [enemyId],
            cardDefId: 1,
          }),
        ).rejects.toThrow();

        expect(await enemyHp(char, enemyId)).toBe(before);
      }, 30_000);
    });
  },
);

verifies(
  ConTraceables.CON_039_A_CAST_FROM_AN_UNEQUIPPED_HAND_SLOT_IS_REJECTED_NOT_IGNORED,
  () => {
    describe('a cast from an unequipped hand slot is rejected', () => {
      it('an empty slot inside the cap is rejected and changes nothing', async () => {
        const char = await createTestCharacter('EmptySlotSpirit');
        const enemyId = await spawnEnemyAt(char);
        const before = await enemyHp(char, enemyId);

        // A level-1 spirit has two active slots; only slot 0 is filled.
        await expect(
          callReducer(char.token, 'damage_enemy', {
            handSlot: 1,
            enemyIds: [enemyId],
          }),
        ).rejects.toThrow(REJECTED);

        expect(await enemyHp(char, enemyId)).toBe(before);
      }, 30_000);

      it('a slot above the spirit active cap is rejected and changes nothing', async () => {
        const char = await createTestCharacter('OverCapSpirit');
        const enemyId = await spawnEnemyAt(char);
        const before = await enemyHp(char, enemyId);

        await expect(
          callReducer(char.token, 'damage_enemy', {
            handSlot: 7,
            enemyIds: [enemyId],
          }),
        ).rejects.toThrow(REJECTED);
        await expect(
          callReducer(char.token, 'damage_enemy', {
            handSlot: -2,
            enemyIds: [enemyId],
          }),
        ).rejects.toThrow(REJECTED);

        expect(await enemyHp(char, enemyId)).toBe(before);
      }, 30_000);

      it('a slot whose card was sacrificed while equipped is rejected, not a panic', async () => {
        const char = await createTestCharacter('DanglingSpirit');
        const enemyId = await spawnEnemyAt(char);
        const before = await enemyHp(char, enemyId);

        const cardInstanceId = await findEquippedCardInstanceId(
          char.token,
          char.characterId,
        );
        await callReducer(char.token, 'sacrifice_card', { cardInstanceId });
        // The equipped_card row still points at the deleted instance.
        const dangling = await sqlRows(
          char.token,
          `SELECT equipped_card_id FROM equipped_card WHERE character_id = ${char.characterId}`,
        );
        expect(dangling).toHaveLength(1);

        await expect(
          callReducer(char.token, 'damage_enemy', {
            handSlot: 0,
            enemyIds: [enemyId],
          }),
        ).rejects.toThrow(REJECTED);

        expect(await enemyHp(char, enemyId)).toBe(before);
      }, 30_000);
    });
  },
);

async function characterMp(char: TestCharacter): Promise<number> {
  const [row] = await sqlRows(
    char.token,
    `SELECT current_mp FROM character WHERE character_id = ${char.characterId}`,
  );
  return row.current_mp;
}

/** The instant MP has been paid up to, in microseconds (a one-element array on the wire). */
async function mpPaidUpTo(char: TestCharacter): Promise<number> {
  const [row] = await sqlRows(
    char.token,
    `SELECT last_mp_regen_at FROM character WHERE character_id = ${char.characterId}`,
  );
  return row.last_mp_regen_at[0];
}

/** The MP the starter card in slot 0 costs, read from the card's own row. */
async function slotZeroCost(char: TestCharacter): Promise<number> {
  const [row] = await sqlRows(
    char.token,
    `SELECT mp_cost FROM card_definition WHERE slug = 'ember-strike'`,
  );
  return row.mp_cost;
}

/** The starter card's cooldown in seconds, read from the card's own row. */
async function slotZeroCooldown(char: TestCharacter): Promise<number> {
  const [row] = await sqlRows(
    char.token,
    `SELECT base_cooldown FROM card_definition WHERE slug = 'ember-strike'`,
  );
  return row.base_cooldown;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Casts at nothing until the pool cannot pay for another cast. An empty list
 * is still a paid cast, so this drains MP without touching any enemy.
 *
 * Waits out the cooldown between casts, because the server enforces it: a
 * tight loop here would be rejected on its second iteration rather than
 * draining anything. Six casts at the starter card's 1.2 s is well inside the
 * calling test's own timeout.
 *
 * Waits once more after the final cast, so the character is left out of MP and
 * *not* mid-cooldown. The cooldown is gated ahead of the MP check, so without
 * that trailing wait the next cast reports the cooldown and a caller testing
 * the MP rule never reaches it.
 */
async function drainBelowCost(char: TestCharacter, cost: number) {
  const cooldownMs = (await slotZeroCooldown(char)) * 1000;
  let first = true;
  while ((await characterMp(char)) >= cost) {
    if (!first) await sleep(cooldownMs);
    first = false;
    await callReducer(char.token, 'damage_enemy', {
      handSlot: 0,
      enemyIds: [],
    });
  }
  if (!first) await sleep(cooldownMs);
}

verifies(
  ConTraceables.CON_040_A_CAST_THE_CALLER_CANNOT_PAY_FOR_IS_REJECTED_WHOLE_AND_ITS_MP_IS_DEDUCTED_WITH_ITS_DAMAGE,
  () => {
    describe('a cast is paid for once, in the transaction that deals its damage', () => {
      it('a cast the caller cannot afford is rejected and changes nothing', async () => {
        const char = await createTestCharacter('BrokeSpirit');
        const cost = await slotZeroCost(char);
        const enemyId = await spawnEnemyAt(char);
        await drainBelowCost(char, cost);
        const mpBefore = await characterMp(char);
        const hpBefore = await enemyHp(char, enemyId);

        await expect(
          callReducer(char.token, 'damage_enemy', {
            handSlot: 0,
            enemyIds: [enemyId],
          }),
        ).rejects.toThrow(/Not enough MP/);

        expect(await enemyHp(char, enemyId)).toBe(hpBefore);
        expect(await characterMp(char)).toBe(mpBefore);
      }, 60_000);

      it('a paid cast lowers MP by exactly the cost and the enemy HP together', async () => {
        const char = await createTestCharacter('PayingSpirit');
        const cost = await slotZeroCost(char);
        const enemyId = await spawnEnemyAt(char);
        const mpBefore = await characterMp(char);
        const hpBefore = await enemyHp(char, enemyId);

        await callReducer(char.token, 'damage_enemy', {
          handSlot: 0,
          enemyIds: [enemyId],
        });

        expect(await characterMp(char)).toBe(mpBefore - cost);
        expect(await enemyHp(char, enemyId)).toBeLessThan(hpBefore);
      }, 30_000);

      it('a cast hitting several enemies is charged once', async () => {
        const char = await createTestCharacter('ConeSpirit');
        const cost = await slotZeroCost(char);
        const ids = [
          await spawnEnemyAt(char),
          await spawnEnemyAt(char),
          await spawnEnemyAt(char),
        ];
        const mpBefore = await characterMp(char);
        const hpBefore = await Promise.all(ids.map((id) => enemyHp(char, id)));

        await callReducer(char.token, 'damage_enemy', {
          handSlot: 0,
          enemyIds: ids,
        });

        expect(await characterMp(char)).toBe(mpBefore - cost);
        for (const [i, id] of ids.entries())
          expect(await enemyHp(char, id)).toBeLessThan(hpBefore[i]);
      }, 30_000);

      it('naming one enemy many times buys neither extra hits nor extra charges', async () => {
        const char = await createTestCharacter('EchoSpirit');
        const cost = await slotZeroCost(char);
        const enemyId = await spawnEnemyAt(char);
        const mpBefore = await characterMp(char);
        const hpBefore = await enemyHp(char, enemyId);

        // Eight hits would kill a 100 HP enemy at any plausible card damage;
        // one hit cannot.
        await callReducer(char.token, 'damage_enemy', {
          handSlot: 0,
          enemyIds: Array(8).fill(enemyId),
        });

        expect(await characterMp(char)).toBe(mpBefore - cost);
        const hpAfter = await enemyHp(char, enemyId);
        expect(hpAfter).toBeLessThan(hpBefore);
        expect(hpAfter).toBeGreaterThan(0);
      }, 30_000);

      it('a cast that connects with nothing still costs the card, and hurts nobody', async () => {
        const char = await createTestCharacter('WhiffSpirit');
        const cost = await slotZeroCost(char);
        const enemyId = await spawnEnemyAt(char);
        const mpBefore = await characterMp(char);
        const hpBefore = await enemyHp(char, enemyId);

        await callReducer(char.token, 'damage_enemy', {
          handSlot: 0,
          enemyIds: [],
        });

        expect(await characterMp(char)).toBe(mpBefore - cost);
        expect(await enemyHp(char, enemyId)).toBe(hpBefore);
      }, 30_000);

      it('spending restamps the MP clock, so an idle stamp cannot refund the cast', async () => {
        const char = await createTestCharacter('StaleStampSpirit');
        const stampBefore = await mpPaidUpTo(char);

        await callReducer(char.token, 'damage_enemy', {
          handSlot: 0,
          enemyIds: [],
        });

        expect(await mpPaidUpTo(char)).toBeGreaterThan(stampBefore);
      }, 30_000);

      it('a bare swing costs no MP', async () => {
        const char = await createTestCharacter('FreeSwingSpirit');
        const enemyId = await spawnEnemyAt(char);
        const mpBefore = await characterMp(char);

        await callReducer(char.token, 'damage_enemy', {
          handSlot: -1,
          enemyIds: [enemyId],
        });

        expect(await characterMp(char)).toBe(mpBefore);
      }, 30_000);
    });
  },
);

/**
 * Swings an enemy that already exists until it is dead — `killOneEnemy`
 * always spawns its own, and this test has to kill the exact enemy whose
 * ledger it just read. Same budget and same stop-on-death check.
 */
async function swingEnemyToDeath(
  char: TestCharacter,
  enemyId: number,
): Promise<void> {
  for (let hit = 0; hit < SWINGS_PER_KILL; hit++) {
    await callReducer(char.token, 'damage_enemy', {
      handSlot: -1,
      enemyIds: [enemyId],
    });
    const [row] = await sqlRows(
      char.token,
      `SELECT alive FROM enemy WHERE enemy_id = ${enemyId}`,
    );
    if (!row || !row.alive) return;
  }
  throw new Error('swingEnemyToDeath: enemy survived the whole swing budget');
}

verifies(
  [
    SwTraceables.SW_075_A_TAUNT_SETS_ITS_CASTERS_THREAT_AT_PARITY_WITH_THE_HIGHEST_ELIGIBLE_STANDING_ON_THAT_ENEMY,
    ConTraceables.CON_049_A_TAUNT_DEALS_NO_DAMAGE_TO_THE_ENEMY_IT_PROVOKES,
  ],
  () => {
    describe('a taunt spends the cast on threat, not damage', () => {
      it('writes the standing a rival the enemy can fight holds, and hurts nobody', async () => {
        const char = await createTestCharacter('TauntSpirit');

        // The taunt is an ordinary card: it has to be owned and equipped
        // before a cast can find it behind a hand slot. Farming first keeps
        // the walk to the drop away from the enemy this test then spawns.
        const tauntInstanceId = await farmCardOfSlug(char, 'stand-firm');
        await callReducer(char.token, 'equip_card', {
          cardInstanceId: tauntInstanceId,
          slotType: { active: [] },
          slotIndex: 1,
        });

        // A second character banks threat on the same enemy: the figure a
        // taunt writes is measured over the other characters this enemy could
        // turn on, so an enemy whose only row is the caster's own would be
        // written back unchanged and assert nothing about the parity.
        const rival = await createTestCharacter('TauntRival');
        await callReducer(rival.token, 'move', { x: char.x, y: char.y });

        const enemyId = await spawnEnemyAt(char);

        // The rival casts from its own starter card — a figure the caster's
        // single bare swing cannot match — so the rival, not the caster, is
        // what the parity figure is set from. Both stand on the enemy's own
        // tile so the cast resolves; the rival then steps back, staying
        // inside deaggroRangePx, which is what keeps it eligible.
        await callReducer(rival.token, 'damage_enemy', {
          handSlot: 0,
          enemyIds: [enemyId],
        });
        const rivalThreat = await threatOf(rival, enemyId);
        expect(
          rivalThreat,
          'the rival must actually have banked threat',
        ).toBeGreaterThan(0);
        await callReducer(rival.token, 'move', { x: char.x + 400, y: char.y });

        // The caster banks a little too, so the taunt has an existing row to
        // write over rather than one to insert.
        await callReducer(char.token, 'damage_enemy', {
          handSlot: -1,
          enemyIds: [enemyId],
        });
        const ownThreat = await threatOf(char, enemyId);
        expect(
          ownThreat,
          'the caster must actually have banked threat',
        ).toBeGreaterThan(0);
        expect(
          rivalThreat,
          "the rival must hold enough for its figure, not the caster's, to set the parity",
        ).toBeGreaterThan(ownThreat);

        const hpBeforeTaunt = await enemyHp(char, enemyId);

        await callReducer(char.token, 'damage_enemy', {
          handSlot: 1,
          enemyIds: [enemyId],
        });

        // The whole point of the branch: no damage resolution ran, so the
        // enemy is exactly where the casts left it.
        expect(await enemyHp(char, enemyId)).toBe(hpBeforeTaunt);

        const rows = await sqlRows(
          char.token,
          `SELECT character_id FROM enemy_threat WHERE enemy_id = ${enemyId}`,
        );
        expect(
          rows,
          'one row per character — the taunt updates a standing, it does not duplicate it',
        ).toHaveLength(2);
        expect(await threatOf(char, enemyId)).toBeCloseTo(rivalThreat, 3);
        expect(await threatOf(rival, enemyId)).toBeCloseTo(rivalThreat, 3);

        // Parity never above: the caster ends level with the rival's standing,
        // not ahead of it — which is what stops two taunters feeding each other
        // a higher figure on every cast.
        expect(await threatOf(char, enemyId)).toBeLessThanOrEqual(rivalThreat);

        // And the half of the cast that does the taking: a window, stamped
        // onto the enemy, naming the caster until it expires.
        const [window] = await sqlRows(
          char.token,
          `SELECT forced_target_character_id, forced_target_until FROM enemy WHERE enemy_id = ${enemyId}`,
        );
        expect(
          optionValue(window?.forced_target_character_id),
          'the taunt must stamp a forced target',
        ).toBe(char.characterId);
        expect(
          optionValue(window?.forced_target_until),
          'the forced target must carry an expiry',
        ).toBeTruthy();
      }, 300_000);
    });

    describe('an opening taunt starts the fight', () => {
      it('acquires an idle enemy onto the caster without the acquisition wiping the window', async () => {
        const char = await createTestCharacter('TauntPullSpirit');
        const tauntInstanceId = await farmCardOfSlug(char, 'stand-firm');
        await callReducer(char.token, 'equip_card', {
          cardInstanceId: tauntInstanceId,
          slotType: { active: [] },
          slotIndex: 1,
        });

        // Spawned 400px off: outside aggroRangePx (300) so the proximity rule
        // cannot acquire it on its own, inside deaggroRangePx (500) so the
        // forced target's own eligibility gate accepts it. The two ranges are
        // what make this an opening taunt rather than an ordinary pull.
        const x = char.x + 400;
        await callReducer(char.token, 'spawn_enemy', {
          zoneId: 1,
          x,
          y: char.y,
          level: 2,
        });
        const spawned = latestBy(
          await sqlRows(
            char.token,
            `SELECT enemy_id, forced_target_character_id FROM enemy WHERE pos_x = ${x} AND pos_y = ${char.y} AND alive = true`,
          ),
          'enemy_id',
        );
        if (!spawned) throw new Error('spawnEnemyAt: no enemy spawned');
        const enemyId = spawned.enemy_id;
        expect(optionValue(spawned.forced_target_character_id)).toBeNull();

        await callReducer(char.token, 'damage_enemy', {
          handSlot: 1,
          enemyIds: [enemyId],
        });

        const [after] = await sqlRows(
          char.token,
          `SELECT target_character_id, forced_target_character_id, forced_target_until FROM enemy WHERE enemy_id = ${enemyId}`,
        );
        expect(
          optionValue(after?.target_character_id),
          'the taunt must have acquired the idle enemy itself',
        ).toBe(char.characterId);
        expect(
          optionValue(after?.forced_target_character_id),
          'the acquisition must not have wiped the window the taunt just wrote',
        ).toBe(char.characterId);
        expect(optionValue(after?.forced_target_until)).toBeTruthy();

        // The window has to survive the tick that reads it, and that same tick
        // has to be alive: the enemy only closes the 400px gap if `enemyTick`
        // keeps running, and a gate that mis-reads the expiry clears the window
        // on the very first one. Both failures show up here rather than as a
        // silent server-side error nothing asserts on.
        await new Promise((resolve) => setTimeout(resolve, 1_200));

        const [later] = await sqlRows(
          char.token,
          `SELECT pos_x, forced_target_character_id FROM enemy WHERE enemy_id = ${enemyId}`,
        );
        expect(
          optionValue(later?.forced_target_character_id),
          'the window must still be live one tick later',
        ).toBe(char.characterId);
        expect(
          Number(later?.pos_x),
          'enemyTick must still be running for this enemy to close the gap',
        ).toBeLessThan(x);
      }, 300_000);
    });
  },
);

verifies(
  [
    SwTraceables.SW_071_DAMAGE_DEALT_TO_AN_ENEMY_ACCUMULATES_THREAT_SCALED_BY_THE_ATTACKERS_THREAT_MODIFIER,
    SwTraceables.SW_073_AN_ENEMYS_THREAT_ROWS_ARE_CLEARED_WHEN_IT_DIES_AND_WHEN_IT_RESETS,
  ],
  () => {
    describe('the threat ledger follows an enemy from its first hit to its death', () => {
      it('records the cast damage on the enemy, and the kill takes the row with it', async () => {
        const char = await createTestCharacter('ThreatSpirit');
        const enemyId = await spawnEnemyAt(char);
        const hpBefore = await enemyHp(char, enemyId);

        await callReducer(char.token, 'damage_enemy', {
          handSlot: 0,
          enemyIds: [enemyId],
        });

        const hpAfter = await enemyHp(char, enemyId);
        const dealt = hpBefore - hpAfter;
        expect(dealt, 'the cast must actually have connected').toBeGreaterThan(
          0,
        );

        const rows = await sqlRows(
          char.token,
          `SELECT threat FROM enemy_threat WHERE enemy_id = ${enemyId}`,
        );
        expect(rows, 'one row for the one character who hit it').toHaveLength(
          1,
        );
        // A fresh life wears no armor, so the effective threatModifier is the
        // race base of 1.0 and the row holds exactly the damage dealt.
        expect(rows[0].threat).toBeCloseTo(dealt, 3);

        await swingEnemyToDeath(char, enemyId);

        const afterDeath = await sqlRows(
          char.token,
          `SELECT threat FROM enemy_threat WHERE enemy_id = ${enemyId}`,
        );
        expect(afterDeath, 'the ledger dies with the enemy').toHaveLength(0);
      }, 60_000);
    });
  },
);

verifies(
  SwTraceables.SW_085_A_CARD_COOLDOWN_IS_ENFORCED_BY_THE_SERVER_AGAINST_ITS_OWN_CLOCK,
  () => {
    describe('the server holds a card to its own cooldown', () => {
      it('rejects an immediate re-cast and stamps the one it let through', async () => {
        const char = await createTestCharacter('CooldownSpirit');
        const enemyId = await spawnEnemyAt(char);

        // A client running its own timer never sends this; one that does not
        // is exactly what the gate exists for, so the test calls the reducer
        // the way a crafted client would.
        await callReducer(char.token, 'damage_enemy', {
          handSlot: 0,
          enemyIds: [enemyId],
        });
        const hpAfterFirst = await enemyHp(char, enemyId);
        const mpAfterFirst = await characterMp(char);

        await expect(
          callReducer(char.token, 'damage_enemy', {
            handSlot: 0,
            enemyIds: [enemyId],
          }),
        ).rejects.toThrow(/still cooling/);

        // Rejected whole: the second cast neither hurt the enemy nor charged
        // MP. `card_cooldown` itself is private, so the stamp it wrote is
        // asserted through the behaviour it produces rather than read back.
        expect(await enemyHp(char, enemyId)).toBe(hpAfterFirst);
        expect(await characterMp(char)).toBe(mpAfterFirst);
      }, 60_000);

      it('allows the re-cast once the cooldown has elapsed', async () => {
        const char = await createTestCharacter('PatientSpirit');
        const enemyId = await spawnEnemyAt(char);
        const cooldownMs = (await slotZeroCooldown(char)) * 1000;

        await callReducer(char.token, 'damage_enemy', {
          handSlot: 0,
          enemyIds: [enemyId],
        });
        const hpAfterFirst = await enemyHp(char, enemyId);

        await sleep(cooldownMs);
        await callReducer(char.token, 'damage_enemy', {
          handSlot: 0,
          enemyIds: [enemyId],
        });

        expect(
          await enemyHp(char, enemyId),
          'the second cast must have connected',
        ).toBeLessThan(hpAfterFirst);
      }, 60_000);

      it('does not gate the bare swing, which names no card', async () => {
        const char = await createTestCharacter('SwingerSpirit');
        const enemyId = await spawnEnemyAt(char);

        const hpBefore = await enemyHp(char, enemyId);
        // Back to back, with no wait: the swing carries no cooldown to gate
        // against, so neither call may be refused.
        for (let i = 0; i < 2; i++)
          await callReducer(char.token, 'damage_enemy', {
            handSlot: -1,
            enemyIds: [enemyId],
          });

        expect(
          await enemyHp(char, enemyId),
          'both swings must have landed',
        ).toBeLessThan(hpBefore);
      }, 60_000);
    });
  },
);

verifies(
  SwTraceables.SW_028_EQUIP_CARD_ENFORCES_LEVEL_GATE_AND_HAND_SLOT_CAP_REPLACING_ONLY_THE_EXACT_SLOT,
  () => {
    describe('a card is never in the hand twice', () => {
      it('rejects the equipped card into a second slot, naming the slot that holds it', async () => {
        const char = await createTestCharacter('DoubleSpirit');
        // A level-1 spirit has two active slots, so slot 1 is free and the
        // rejection cannot be the hand-full gate wearing this one's clothes.
        const cardInstanceId = await findEquippedCardInstanceId(
          char.token,
          char.characterId,
        );

        await expect(
          callReducer(char.token, 'equip_card', {
            cardInstanceId,
            slotType: { active: [] },
            slotIndex: 1,
          }),
        ).rejects.toThrow(/already equipped in active slot 0/);

        const rows = await sqlRows(
          char.token,
          `SELECT slot_index FROM equipped_card WHERE character_id = ${char.characterId}`,
        );
        expect(rows, 'the card is still in exactly one slot').toHaveLength(1);
        expect(rows[0].slot_index).toBe(0);
      }, 60_000);

      it('still replaces a card in the slot it already occupies', async () => {
        const char = await createTestCharacter('ReseatSpirit');
        const cardInstanceId = await findEquippedCardInstanceId(
          char.token,
          char.characterId,
        );

        // The slot being replaced is excluded from the duplicate check, so
        // re-seating a card where it already sits is not a rejection.
        await callReducer(char.token, 'equip_card', {
          cardInstanceId,
          slotType: { active: [] },
          slotIndex: 0,
        });

        const rows = await sqlRows(
          char.token,
          `SELECT slot_index FROM equipped_card WHERE character_id = ${char.characterId}`,
        );
        expect(rows).toHaveLength(1);
        expect(rows[0].slot_index).toBe(0);
      }, 60_000);
    });
  },
);
