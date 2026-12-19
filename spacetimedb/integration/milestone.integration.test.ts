// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * Black-box integration tests for the tutorial-hint milestone record, against
 * a LIVE published SpacetimeDB instance — same preconditions and same REST
 * client as prologue.integration.test.ts (see that file's header, and
 * spacetimedb/integration/client.ts).
 *
 * `markMilestoneSeen` reads and writes `account_progress` through the module
 * context with no pure function inside it, so the dedupe and the range guard
 * can only be asserted against a running module; the unit suite asserts their
 * *order* from the source text, which is a different claim.
 *
 * NOTE on the one acceptance criterion this cannot reach, in both specs: "an
 * uninitialised account is rejected". `onConnect` inserts the row for every
 * identity the moment it connects, and a REST reducer call is a connection, so
 * no client can be the caller and lack the row. The guard stays in the reducer
 * because `onConnect` owns row creation and that is the trust seam, but it is
 * asserted by review of index.ts#markMilestoneSeen — same as the prologue
 * flag's equivalent guard.
 *
 * No character is created: the record is account-scoped, and hints fire for a
 * life that this test does not need to exist.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import {
  callReducer,
  mintIdentity,
  sqlRows,
  isServerUp,
  type TestIdentity,
} from './client';
import {
  verifies,
  ConTraceables,
  SwTraceables,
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
}, 30_000);

/** The ceiling the module declares; mirrored by `client/src/tutorialHints.ts`. */
const MILESTONE_ID_MAX = 64;

/**
 * The identity's recorded milestone ids. A Vec comes back as the raw JSON the
 * wire format uses, which for a `Vec<u32>` is a plain array of numbers — the
 * assertion below fails loudly rather than silently passing if that changes.
 */
async function seenIds(id: TestIdentity): Promise<number[]> {
  const [row] = await sqlRows(
    id.token,
    'SELECT unlocked_milestone_ids ' +
      `FROM account_progress WHERE account_identity = 0x${id.identity}`,
  );
  if (!row) throw new Error('account_progress row not found for this identity');
  const raw = row.unlocked_milestone_ids;
  if (!Array.isArray(raw))
    throw new Error(`unlocked_milestone_ids is not an array: ${String(raw)}`);
  return raw as number[];
}

verifies(
  SwTraceables.SW_061_MARK_MILESTONE_SEEN_RECORDS_AN_ID_ONCE_PER_ACCOUNT,
  () => {
    describe('markMilestoneSeen records an id once per account', () => {
      it('records a shown hint and ignores the same hint again', async () => {
        const id = await mintIdentity();
        expect(await seenIds(id), 'a fresh account has seen no hints').toEqual(
          [],
        );

        await callReducer(id.token, 'mark_milestone_seen', { milestoneId: 3 });
        // Each REST call authenticates afresh, so this read is already on the
        // far side of a reconnect: the record is on the row, not in a session.
        expect(await seenIds(id)).toEqual([3]);

        // The client calls this as it draws, and two triggers in one frame is
        // normal — a kill can drop a card and gear together — so a repeat has
        // to be a no-op rather than a second entry or a surfaced failure.
        await callReducer(id.token, 'mark_milestone_seen', { milestoneId: 3 });
        expect(await seenIds(id)).toEqual([3]);
      }, 30_000);

      it('appends further hints without disturbing the first', async () => {
        const id = await mintIdentity();

        await callReducer(id.token, 'mark_milestone_seen', { milestoneId: 2 });
        await callReducer(id.token, 'mark_milestone_seen', { milestoneId: 7 });

        expect(await seenIds(id)).toEqual([2, 7]);
      }, 30_000);

      it('is account-scoped: one account seeing a hint leaves another alone', async () => {
        const taught = await mintIdentity();
        const untaught = await mintIdentity();

        await callReducer(taught.token, 'mark_milestone_seen', {
          milestoneId: 5,
        });

        expect(await seenIds(taught)).toEqual([5]);
        expect(
          await seenIds(untaught),
          'the record is per-account, not global',
        ).toEqual([]);
      }, 30_000);
    });
  },
);

verifies(
  ConTraceables.CON_038_A_MILESTONE_ID_OUTSIDE_THE_SERVERS_CEILING_IS_REJECTED,
  () => {
    describe('a milestone id outside the ceiling is rejected, not stored', () => {
      it.each([0, MILESTONE_ID_MAX + 1])(
        'rejects id %i and leaves the array untouched',
        async (milestoneId) => {
          const id = await mintIdentity();

          await expect(
            callReducer(id.token, 'mark_milestone_seen', { milestoneId }),
          ).rejects.toThrow();

          expect(
            await seenIds(id),
            'a rejected id is not stored, clamped, or counted',
          ).toEqual([]);
        },
        30_000,
      );

      // The boundaries are the half that a clamp or an off-by-one would break
      // quietly: rejecting everything would also pass the test above.
      it.each([1, MILESTONE_ID_MAX])(
        'accepts boundary id %i',
        async (id_) => {
          const id = await mintIdentity();

          await callReducer(id.token, 'mark_milestone_seen', {
            milestoneId: id_,
          });

          expect(await seenIds(id)).toEqual([id_]);
        },
        30_000,
      );
    });
  },
);
