// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * Black-box integration tests against a LIVE, published SpacetimeDB instance
 * (the same local dev loop `pnpm run db:start` + `pnpm run
 * spacetime:publish:local` stands up) — real HTTP calls, real reducers, real
 * table reads, no mocks. This is the same workflow used to verify the
 * feature manually during development, automated so it can be re-run instead
 * of re-typed.
 *
 * Precondition: a SpacetimeDB instance for database "spiritbound" must
 * already be running and published (SPACETIME_HOST env var to point at a
 * non-default host; see spacetimedb/integration/client.ts). This suite does
 * not start Docker or publish the module itself — see the root README/
 * CLAUDE.md for the `db:start` / `spacetime:publish:local` scripts.
 *
 * Covers the permadeath retention rules from the Death & Retention story
 * (docs/spec/stories/): gear is always lost, cards survive death only if
 * attuned. Each `describe`/`it` below carries its own `verifies()` anchor to
 * the exact spec it covers — see those anchors for the specific ids.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { callReducer, sqlRows, isServerUp, ReducerError } from './client';
import {
  createTestCharacter,
  characterMarks,
  findEquippedCardInstanceId,
  cardDefIdOfSlug,
  farmCardOfSlug,
  farmItemDrop,
  farmCardOfRarity,
  killOneEnemy,
  type TestCharacter,
} from './helpers';
import {
  verifies,
  ConTraceables,
  SwTraceables,
  SysTraceables,
} from '../../src/clew/traceables/clew';

beforeAll(async () => {
  const up = await isServerUp();
  if (!up) {
    throw new Error(
      'No SpacetimeDB instance reachable at ' +
        (process.env.SPACETIME_HOST ?? 'http://localhost:3000') +
        ' — run `pnpm run db:start` then `pnpm run spacetime:publish:local` first ' +
        '(see CLAUDE.md), or set SPACETIME_HOST to point at one that is already up.',
    );
  }
  // Idempotent upserts (slug is the key) — safe to call even if a previous
  // run, or the developer, already seeded this instance.
  const { mintIdentity } = await import('./client');
  const seeder = await mintIdentity();
  await callReducer(seeder.token, 'seed_cards', {});
  await callReducer(seeder.token, 'seed_items', {});
}, 30_000);

async function killLethally(char: TestCharacter): Promise<void> {
  await callReducer(char.token, 'apply_damage', {
    targetCharacterId: char.characterId,
    rawDamage: 99_999,
    school: { physical: [] },
  });
}

verifies(
  SysTraceables.SYS_006_DEATH_DESTROYS_GEAR_AND_UN_ATTUNED_CARDS_KEEPS_ONLY_WHAT_WAS_ATTUNED,
  () => {
    describe('permadeath: gear and card retention', () => {
      it('an attuned card survives death; the un-equipped, un-attuned copy of it does not', async () => {
        // Two independent characters so each gets its own fresh tutorial-grant
        // card (startLife auto-grants + auto-equips one "ember-strike" per
        // life) — one attuned before death, one left as-is.
        const survivor = await createTestCharacter('AttunedSpirit');
        const casualty = await createTestCharacter('UnattunedSpirit');

        const survivorCardId = await findEquippedCardInstanceId(
          survivor.token,
          survivor.characterId,
        );
        const casualtyCardId = await findEquippedCardInstanceId(
          casualty.token,
          casualty.characterId,
        );

        await callReducer(survivor.token, 'toggle_attune', {
          cardInstanceId: survivorCardId,
        });
        const [beforeDeath] = await sqlRows(
          survivor.token,
          `SELECT attuned FROM card_instance WHERE card_instance_id = ${survivorCardId}`,
        );
        expect(beforeDeath.attuned).toBe(true);

        await killLethally(survivor);
        await killLethally(casualty);

        const [survivorChar] = await sqlRows(
          survivor.token,
          `SELECT alive, current_hp FROM character WHERE character_id = ${survivor.characterId}`,
        );
        expect(survivorChar.alive).toBe(false);
        expect(survivorChar.current_hp).toBe(0);

        const survivorCard = await sqlRows(
          survivor.token,
          `SELECT card_instance_id FROM card_instance WHERE card_instance_id = ${survivorCardId}`,
        );
        expect(survivorCard, 'attuned card must survive death').toHaveLength(1);

        const casualtyCard = await sqlRows(
          casualty.token,
          `SELECT card_instance_id FROM card_instance WHERE card_instance_id = ${casualtyCardId}`,
        );
        expect(
          casualtyCard,
          'un-attuned card must be destroyed on death',
        ).toHaveLength(0);

        // Equipped-card slots always clear on death, independent of attunement
        // (retention decides whether the underlying card instance itself
        // survives — being equipped never does).
        const survivorEquip = await sqlRows(
          survivor.token,
          `SELECT equipped_card_id FROM equipped_card WHERE character_id = ${survivor.characterId}`,
        );
        expect(survivorEquip).toHaveLength(0);
      }, 30_000);

      verifies(
        SwTraceables.SW_025_ATTUNING_PAST_A_RARITY_SLOT_BUDGET_IS_REJECTED_UN_ATTUNING_NEVER_IS,
        () =>
          it("attuning a second common card past a level-1 spirit's one-slot common budget is rejected", async () => {
            // A fresh spirit is level 1: computeAttunementSlots(1).common === 1
            // (see rules/death.ts and its unit tests) — this test proves the
            // *reducer* actually enforces that budget end-to-end over real HTTP
            // calls, which the pure-function unit tests can't, since they never
            // touch toggleAttune's ownership/lookup/error-throwing wiring.
            const char = await createTestCharacter('BudgetSpirit');
            const firstCardId = await findEquippedCardInstanceId(
              char.token,
              char.characterId,
            );
            await callReducer(char.token, 'toggle_attune', {
              cardInstanceId: firstCardId,
            });

            const secondCommonCardId = await farmCardOfRarity(char, 'common');

            await expect(
              callReducer(char.token, 'toggle_attune', {
                cardInstanceId: secondCommonCardId,
              }),
            ).rejects.toThrow(ReducerError);

            const [second] = await sqlRows(
              char.token,
              `SELECT attuned FROM card_instance WHERE card_instance_id = ${secondCommonCardId}`,
            );
            expect(
              second.attuned,
              'rejected attune must not have taken effect',
            ).toBe(false);
          }, 90_000),
      );
    });
  },
);

verifies(
  SwTraceables.SW_026_DEATH_ALWAYS_DESTROYS_GEAR_AND_A_SPIRITLESS_ACCOUNT_LOSES_EVERY_CARD,
  () => {
    describe('permadeath: gear is always lost', () => {
      it('a picked-up item instance is destroyed on death, whether or not it was ever equipped', async () => {
        const char = await createTestCharacter('GearSpirit');
        const drop = await farmItemDrop(char);

        await callReducer(char.token, 'pickup_item', {
          dropId: drop.itemDropId,
        });
        // Scoped to this character: the database outlives the run, so any
        // other suite that picks up the same definition and does not die
        // leaves a row this would otherwise pick up and then expect to be
        // destroyed by *this* character's death.
        //
        // Newest of them, because the character can already own this very
        // definition: `startLife` grants the starter weapon, which the farm
        // can also drop. Taking an arbitrary row would let the starter grant
        // satisfy the assertion below while `pickup_item` did nothing.
        const owned = await sqlRows(
          char.token,
          `SELECT item_instance_id FROM item_instance
             WHERE item_def_id = ${drop.itemDefId}
               AND owner_character_id = ${char.characterId}`,
        );
        const beforeDeath = owned.reduce<(typeof owned)[number] | undefined>(
          (best, row) =>
            !best || row.item_instance_id > best.item_instance_id ? row : best,
          undefined,
        );
        expect(
          beforeDeath,
          'pickup must create a real item_instance row',
        ).toBeTruthy();

        await killLethally(char);

        const afterDeath = await sqlRows(
          char.token,
          `SELECT item_instance_id FROM item_instance WHERE item_instance_id = ${beforeDeath!.item_instance_id}`,
        );
        expect(
          afterDeath,
          'item instance must be destroyed on death',
        ).toHaveLength(0);
      }, 60_000);
    });
  },
);

verifies(
  [
    SwTraceables.SW_066_DEATH_DESTROYS_THE_MARKS_A_CHARACTER_CARRIED_AND_THE_NEXT_LIFE_STARTS_AT_ZERO,
    ConTraceables.CON_041_MARKS_LIVE_ON_THE_CHARACTER_ROW_AND_NEVER_ON_ACCOUNT_PROGRESS,
  ] as const,
  () => {
    describe("marks are the body's: earned, destroyed, never account-level", () => {
      it('a life starts at zero, death destroys what it held, the next life starts at zero', async () => {
        const char = await createTestCharacter('MarksBodySpirit');
        expect(
          await characterMarks(char),
          'a first life starts with nothing',
        ).toBe(0);

        await killOneEnemy(char);
        const earned = await characterMarks(char);
        expect(
          earned,
          'a kill must actually pay before it can be lost',
        ).toBeGreaterThan(0);

        await killLethally(char);
        const [corpse] = await sqlRows(
          char.token,
          `SELECT alive, marks FROM character WHERE character_id = ${char.characterId}`,
        );
        expect(corpse.alive).toBe(false);
        expect(Number(corpse.marks), 'the corpse keeps none of it').toBe(0);

        // The next life is a different row on the same identity. It spawns
        // at the shared start position inside a seeded enemy's aggro range,
        // so the move back to the private sector comes first — the same
        // race tutorialCompletion's restartLife guards against.
        await callReducer(char.token, 'start_life', {
          spiritName: 'MarksBodySpiritSecond',
        });
        await callReducer(char.token, 'move', { x: char.x, y: char.y });
        const [next] = await sqlRows(
          char.token,
          `SELECT alive, marks FROM character WHERE account_identity = 0x${char.identity} AND alive = true`,
        );
        expect(next, 'start_life must have created the next life').toBeTruthy();
        expect(next.alive).toBe(true);
        expect(
          Number(next.marks),
          "the new life starts with none of the old one's money",
        ).toBe(0);

        // The account row has no currency column to fall back on: adding one
        // breaks here rather than passing review.
        await expect(
          sqlRows(char.token, 'SELECT marks FROM account_progress'),
        ).rejects.toThrow();
      }, 90_000);
    });
  },
);

/** Die and start the next life, moved back out of the spawn's enemies at once. */
async function nextLife(char: TestCharacter): Promise<TestCharacter> {
  await killLethally(char);
  await callReducer(char.token, 'start_life', { spiritName: 'NextLife' });
  await callReducer(char.token, 'move', { x: char.x, y: char.y });
  const [row] = await sqlRows(
    char.token,
    `SELECT character_id FROM character WHERE account_identity = 0x${char.identity} AND alive = true`,
  );
  return { ...char, characterId: row.character_id };
}

verifies(
  SwTraceables.SW_093_EVERY_LIFE_STARTS_WITH_THE_STARTER_CARD_EQUIPPED,
  () => {
    describe('the starter card on every life', () => {
      /** The account's one starter card, asserted to be equipped in active slot 0. */
      async function equippedStarter(char: TestCharacter): Promise<number> {
        const owned = await sqlRows(
          char.token,
          `SELECT card_instance_id FROM card_instance WHERE owner_identity = 0x${char.identity} AND card_def_id = ${cardDefIdOfSlug('ember-strike')}`,
        );
        expect(owned, 'exactly one starter card').toHaveLength(1);
        const hand = await sqlRows(
          char.token,
          `SELECT card_instance_id, slot_index FROM equipped_card WHERE character_id = ${char.characterId}`,
        );
        expect(hand).toEqual([
          { card_instance_id: owned[0].card_instance_id, slot_index: 0 },
        ]);
        return owned[0].card_instance_id;
      }

      it('is granted again when nothing was attuned', async () => {
        const char = await createTestCharacter('NothingAttuned');
        const first = await equippedStarter(char);
        expect(await equippedStarter(await nextLife(char))).not.toBe(first);
      }, 30_000);

      it('is granted again when another card survived', async () => {
        const char = await createTestCharacter('OtherAttuned');
        const other = await farmCardOfSlug(char, 'spirit-ward');
        await callReducer(char.token, 'toggle_attune', {
          cardInstanceId: other,
        });

        await equippedStarter(await nextLife(char));
        expect(
          await sqlRows(
            char.token,
            `SELECT card_instance_id FROM card_instance WHERE card_instance_id = ${other}`,
          ),
        ).toHaveLength(1);
      }, 180_000);

      it('is the same card when it was attuned', async () => {
        const char = await createTestCharacter('StarterAttuned');
        const first = await equippedStarter(char);
        await callReducer(char.token, 'toggle_attune', {
          cardInstanceId: first,
        });
        expect(await equippedStarter(await nextLife(char))).toBe(first);
      }, 30_000);
    });
  },
);

describe('sanity: reducers reject bad input the same way over HTTP as in-process', () => {
  it('toggle_attune on a nonexistent card raises a SenderError (HTTP 530)', async () => {
    const char = await createTestCharacter('SanitySpirit');
    await expect(
      callReducer(char.token, 'toggle_attune', { cardInstanceId: 999_999_999 }),
    ).rejects.toThrow(ReducerError);
  });
});

verifies(
  SwTraceables.SW_094_APPLY_DAMAGE_ONLY_DAMAGES_THE_CALLERS_OWN_CHARACTER,
  () => {
    describe('apply_damage aimed at somebody else', () => {
      it('is refused, and the character it was aimed at lives', async () => {
        const victim = await createTestCharacter('VictimSpirit');
        const attacker = await createTestCharacter('AttackerSpirit');

        await expect(
          callReducer(attacker.token, 'apply_damage', {
            targetCharacterId: victim.characterId,
            rawDamage: 99_999,
            school: { physical: [] },
          }),
        ).rejects.toThrow(/only damages your own character/);

        // Lethal damage would have killed it outright, and death is what
        // destroys the gear and the cards: `alive` is the whole assertion.
        const [row] = await sqlRows(
          victim.token,
          `SELECT alive FROM character WHERE character_id = ${victim.characterId}`,
        );
        expect(row.alive).toBe(true);
      }, 60_000);

      it('still hurts the caller\u2019s own character', async () => {
        const char = await createTestCharacter('SelfHarmSpirit');
        const [before] = await sqlRows(
          char.token,
          `SELECT current_hp FROM character WHERE character_id = ${char.characterId}`,
        );

        await callReducer(char.token, 'apply_damage', {
          targetCharacterId: char.characterId,
          rawDamage: 40,
          school: { physical: [] },
        });

        const [after] = await sqlRows(
          char.token,
          `SELECT current_hp FROM character WHERE character_id = ${char.characterId}`,
        );
        expect(Number(after.current_hp)).toBeLessThan(
          Number(before.current_hp),
        );
      }, 60_000);
    });
  },
);
