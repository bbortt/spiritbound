// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * client/src/db.test.ts — how a refused reducer call is reported.
 *
 * The generated accessors return a promise and reject when the reducer throws,
 * so a caller that optimistically booked something for the cast has to hear
 * about the refusal. Before this existed the rejection was neither logged nor
 * reported: the wrapper only caught a synchronous throw, which a
 * promise-returning call never has.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { callReducer } from './db';
import { verifies, ConTraceables } from '../../src/clew/traceables/clew';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.restoreAllMocks();
});

verifies(
  ConTraceables.CON_040_A_CAST_THE_CALLER_CANNOT_PAY_FOR_IS_REJECTED_WHOLE_AND_ITS_MP_IS_DEDUCTED_WITH_ITS_DAMAGE,
  () => {
    describe('callReducer', () => {
      it('reports a rejected call to the caller, so it can undo its booking', async () => {
        const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
        const onError = vi.fn();
        const refusal = new Error('Not enough MP');

        callReducer('damageEnemy', () => Promise.reject(refusal), onError);
        await flush();

        expect(onError).toHaveBeenCalledWith(refusal);
        expect(logged).toHaveBeenCalled();
      });

      it('reports a synchronous throw the same way', () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const onError = vi.fn();
        const boom = new Error('no connection');

        callReducer(
          'damageEnemy',
          () => {
            throw boom;
          },
          onError,
        );

        expect(onError).toHaveBeenCalledWith(boom);
      });

      it('leaves a booking alone when the call is accepted', async () => {
        const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
        const onError = vi.fn();

        callReducer('damageEnemy', () => Promise.resolve(), onError);
        callReducer('move', () => undefined, onError);
        await flush();

        expect(onError).not.toHaveBeenCalled();
        expect(logged).not.toHaveBeenCalled();
      });
    });
  },
);
