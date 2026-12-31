// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { realizes, SwTraceables } from '../../src/clew/traceables/clew';
import type { EquippedRow } from './castSlots';

/**
 * The passive cards a character holds, in slot order. A slot whose instance or
 * definition is missing yields none: the row has not arrived, or the card was
 * sacrificed.
 */
export const equippedPassives = realizes(
  SwTraceables.SW_092_THE_HUD_AND_THE_CHARACTER_SHEET_NAME_THE_EQUIPPED_PASSIVE_CARDS,
  function equippedPassives<Def>(
    characterId: bigint,
    equipped: Iterable<EquippedRow>,
    instanceDefId: (cardInstanceId: bigint) => number | undefined,
    defs: (cardDefId: number) => Def | undefined,
  ): { slotIndex: number; def: Def }[] {
    const out: { slotIndex: number; def: Def }[] = [];
    for (const row of equipped) {
      if (row.characterId !== characterId || row.slotType.tag !== 'Passive')
        continue;
      const defId = instanceDefId(row.cardInstanceId);
      const def = defId === undefined ? undefined : defs(defId);
      if (def) out.push({ slotIndex: row.slotIndex, def });
    }
    return out.sort((a, b) => a.slotIndex - b.slotIndex);
  },
);
