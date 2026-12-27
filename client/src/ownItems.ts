// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import type { EquippedItem, ItemInstance } from './db';
import { SwTraceables, realizes } from '../../src/clew/traceables/clew';

/** Everything the character carries or wears, out of every player's rows. */
export const ownItems = realizes(
  SwTraceables.SW_082_THE_BAG_IS_FILLED_FROM_THE_ROW_CACHE_WHEN_THE_CHARACTER_ARRIVES,
  function ownItems(
    characterId: bigint,
    instances: Iterable<ItemInstance>,
    equipped: Iterable<EquippedItem>,
  ): { instances: ItemInstance[]; equipped: EquippedItem[] } {
    return {
      instances: [...instances].filter(
        (row) => row.ownerCharacterId === characterId,
      ),
      equipped: [...equipped].filter((row) => row.characterId === characterId),
    };
  },
);
