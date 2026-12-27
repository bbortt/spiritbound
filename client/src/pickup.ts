// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { SwTraceables, realizes } from '../../src/clew/traceables/clew';

export interface Drop {
  kind: 'card' | 'item';
  id: bigint;
  posX: number;
  posY: number;
}

/** Card and item drops number their ids separately, so the kind is part of the key. */
export const dropKey = ({ kind, id }: Pick<Drop, 'kind' | 'id'>): string =>
  `${kind}:${id}`;

/**
 * One request for one drop: the key stays while the answer is outstanding, so
 * the next press takes the next drop, and is dropped again when the server
 * refuses, so the same drop can be asked for a second time.
 */
export const askOnce = realizes(
  SwTraceables.SW_083_A_PICKUP_IS_ANNOUNCED_WHEN_THE_SERVER_ANSWERS_ONE_REQUEST_PER_DROP,
  async function askOnce(
    pending: Set<string>,
    drop: Drop,
    ask: () => Promise<unknown>,
  ): Promise<void> {
    const key = dropKey(drop);
    pending.add(key);
    try {
      await ask();
    } catch (error) {
      pending.delete(key);
      throw error;
    }
  },
);

/** The nearest drop in range that has not been asked for yet. */
export const nearestDrop = realizes(
  SwTraceables.SW_083_A_PICKUP_IS_ANNOUNCED_WHEN_THE_SERVER_ANSWERS_ONE_REQUEST_PER_DROP,
  function nearestDrop(
    x: number,
    y: number,
    rangePx: number,
    drops: Iterable<Drop>,
    pending: ReadonlySet<string>,
  ): Drop | null {
    let nearest: Drop | null = null;
    let nearestD2 = rangePx * rangePx;
    for (const drop of drops) {
      const d2 = (x - drop.posX) ** 2 + (y - drop.posY) ** 2;
      if (d2 >= nearestD2 || pending.has(dropKey(drop))) continue;
      nearestD2 = d2;
      nearest = drop;
    }
    return nearest;
  },
);
