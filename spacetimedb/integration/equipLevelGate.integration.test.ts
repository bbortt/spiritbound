// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * Black-box integration tests for the equip min-level gate, against a LIVE,
 * published SpacetimeDB instance — see death.integration.test.ts for the
 * precondition this suite shares (`pnpm run db:start` +
 * `pnpm run spacetime:publish:local`). The spec this covers is named by the
 * `verifies` anchor below.
 *
 * The gate only became reachable once equipment.json shipped items above
 * minLevel 1: drops are gated on the ENEMY's level plus headroom and pickup is
 * proximity-only, so a level-1 character can carry gear ten levels above it.
 *
 * The item is handed to the character by `helpers.grantItemDrop` rather than
 * waited for. This suite used to farm level-8 enemies in a
 * `rounds × SWINGS_PER_KILL` loop until the drop roll produced something the
 * character could not yet equip, so a red run reported how the dice had fallen
 * rather than anything about the change under review — and its give-up message
 * blamed the level curve and the hit budget, both of which were innocent: the
 * test had simply not been handed the item it was waiting for (issue #153).
 * The grant writes the same `itemDrop` row the roll writes, so the pickup, the
 * level comparison and the gate itself are all still the real path; only the
 * wait is gone.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { callReducer, sqlRows, isServerUp } from './client';
import {
  characterLevel,
  createTestCharacter,
  grantItemDrop,
  raiseToLevel,
  type TestCharacter,
} from './helpers';
import { loadEquipment } from '../../content/equipmentLoader';
import { SwTraceables, verifies } from '../../src/clew/traceables/clew';

const ITEMS = loadEquipment();

/**
 * The definition this suite asks for: the cheapest item that is still above a
 * starting character's level, so `raiseToLevel` takes the shortest walk to the
 * boundary and the gate fires at the first level it can fire at. Ties on
 * `minLevel` break on the slug, which keeps the pick stable when equipment.json
 * ships another item at the same level.
 *
 * The current answer is copper-band (a ring, minLevel 2) — a slot no life
 * starts wearing, so the level gate is the only rule in play here rather than
 * the level gate plus same-slot replacement of the starter weapon.
 */
const TARGET_ITEM = (() => {
  const candidates = ITEMS.filter(
    (item) => item.slot && item.minLevel > 1,
  ).sort((a, b) => a.minLevel - b.minLevel || a.slug.localeCompare(b.slug));
  if (candidates.length === 0)
    throw new Error(
      'equipment.json ships no item above minLevel 1 — there is nothing for the ' +
        'equip level gate to refuse',
    );
  return candidates[0];
})();

/**
 * equipment.json declares slots snake_case (`main_hand`), but the wire format
 * takes the module's camelCase variant aliases: sending `main_hand` is
 * rejected with "unknown variant `main_hand`, expected one of ... `mainHand`
 * ...". Single-word slots are identical under both spellings, and the pick
 * above is a single-word one, so the compound spellings are asserted directly
 * rather than left to whichever item a drop roll happened to hand over.
 */
function wireSlot(slot: string): string {
  return slot.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
}

/**
 * The character's equipped_item rows for one instance.
 *
 * Scoped to the instance rather than counting every slot the character has
 * filled, because a life does not start empty-handed: `startLife` grants and
 * equips the starter weapon, so "how many rows does this character have" is
 * not the same question as "is this item equipped".
 */
async function equippedRows(char: TestCharacter, itemInstanceId: number) {
  return sqlRows(
    char.token,
    `SELECT equipped_item_id FROM equipped_item
       WHERE character_id = ${char.characterId}
         AND item_instance_id = ${itemInstanceId}`,
  );
}

beforeAll(async () => {
  if (!(await isServerUp()))
    throw new Error(
      'SpacetimeDB is not reachable — start it and publish the module first',
    );
});

verifies(SwTraceables.SW_055_EQUIP_ENFORCES_THE_ITEMS_MIN_LEVEL, () => {
  describe('equip min-level gate', () => {
    it('refuses an over-level item, then accepts it once the character has the level', async () => {
      const char = await createTestCharacter('LevelGateSpirit');
      const startLevel = await characterLevel(char);

      // Deterministic: the item is granted, not rolled for. If this fails, the
      // message names which of the two realistic reasons it was — a stale
      // database (no `spawn_item_drop` in it) or content and the seeded
      // item_definition table disagreeing — rather than pointing at the level
      // curve or the hit budget, which no longer exist here to be at fault.
      const drop = await grantItemDrop(char, TARGET_ITEM.slug);

      const [def] = await sqlRows(
        char.token,
        `SELECT slug, min_level FROM item_definition WHERE item_def_id = ${drop.itemDefId}`,
      );
      expect(
        def,
        'the granted drop must resolve to an item definition',
      ).toBeTruthy();
      expect(
        def.min_level,
        'the target must sit above the level this test starts at',
      ).toBeGreaterThan(startLevel);

      const content = ITEMS.find((item) => item.slug === def.slug);
      if (!content?.slot)
        throw new Error(`no slot for ${def.slug} in equipment.json`);
      const slot = content.slot;

      // Pickup is range-checked (config.drops.pickupRangePx), and the granted
      // drop sits on the character's own tile — the same call a player makes
      // over a drop they walked up to.
      await callReducer(char.token, 'pickup_item', { dropId: drop.itemDropId });

      // Scoped to the granted definition: the character also owns the starter
      // weapon `startLife` equipped, and an unscoped query can hand back that
      // one instead — which is equippable at level 1, so the gate under test
      // would never fire.
      const [inst] = await sqlRows(
        char.token,
        `SELECT item_instance_id FROM item_instance
           WHERE owner_character_id = ${char.characterId}
             AND item_def_id = ${drop.itemDefId}`,
      );
      expect(inst, 'pickup must create an item_instance row').toBeTruthy();

      const equip = () =>
        callReducer(char.token, 'equip_item', {
          itemInstanceId: inst.item_instance_id,
          slot: { [wireSlot(slot)]: [] },
          slotOrdinal: 0,
        });

      expect(
        await characterLevel(char),
        'the granted item must still be above the character’s level',
      ).toBeLessThan(def.min_level);

      await expect(
        equip(),
        `${def.slug} (minLevel ${def.min_level}) must be refused below that level`,
      ).rejects.toThrow(
        // Pinned to this gate's own message. `ReducerError` alone would also
        // be satisfied by "not owned", "not equippable" or a malformed slot
        // argument, so the assertion would survive deleting the gate.
        new RegExp(`Requires character level ${def.min_level}`),
      );

      expect(
        await equippedRows(char, inst.item_instance_id),
        'a refused equip must not write an equipped_item row',
      ).toHaveLength(0);

      // Land exactly on the required level, so the same call proves the
      // boundary is inclusive rather than merely passing somewhere above it.
      await raiseToLevel(char, def.min_level);
      expect(
        await characterLevel(char),
        'raiseToLevel must land on the requirement, not past it',
      ).toBe(def.min_level);

      await equip();
      expect(
        await equippedRows(char, inst.item_instance_id),
        'the same equip must succeed once the level requirement is met',
      ).toHaveLength(1);
    }, 120_000);

    it('spells compound slots the way the wire format expects', () => {
      // Its own assertion because the item the gate test grants has a
      // single-word slot: without this, nothing in the suite would notice if
      // the conversion regressed, and the compound case would be back to
      // depending on a drop roll to show up.
      expect(wireSlot('main_hand')).toBe('mainHand');
      expect(wireSlot('off_hand')).toBe('offHand');
      expect(wireSlot('ring')).toBe('ring');
    });
  });
});
