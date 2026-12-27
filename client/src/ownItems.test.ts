// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, expect, it } from 'vitest';
import type { EquippedItem, ItemInstance } from './db';
import { ownItems } from './ownItems';
import { SwTraceables, verifies } from '../../src/clew/traceables/clew';

const inst = (itemInstanceId: bigint, ownerCharacterId: bigint) =>
  ({ itemInstanceId, ownerCharacterId, itemDefId: 3n }) as ItemInstance;
const worn = (equippedItemId: bigint, characterId: bigint) =>
  ({ equippedItemId, characterId }) as EquippedItem;

verifies(
  SwTraceables.SW_082_THE_BAG_IS_FILLED_FROM_THE_ROW_CACHE_WHEN_THE_CHARACTER_ARRIVES,
  () => {
    describe('ownItems', () => {
      it('keeps every copy of the same item', () => {
        const caps = [inst(1n, 7n), inst(2n, 7n), inst(3n, 7n), inst(4n, 7n)];
        expect(ownItems(7n, caps, []).instances).toEqual(caps);
      });

      it("leaves out another character's items and gear", () => {
        const own = ownItems(
          7n,
          [inst(1n, 7n), inst(2n, 8n)],
          [worn(1n, 8n), worn(2n, 7n)],
        );
        expect(own.instances).toEqual([inst(1n, 7n)]);
        expect(own.equipped).toEqual([worn(2n, 7n)]);
      });
    });
  },
);
