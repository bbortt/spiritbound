// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, it, expect } from 'vitest';
import {
  resolveHit,
  resolveHeal,
  clampHealToMissingHp,
  scalePower,
  decideCastCooldown,
  type HitInput,
} from './combat';
import { EMPTY_STAT_BLOCK, type StatBlock } from '../types';
import {
  verifies,
  SwTraceables,
  ConTraceables,
} from '../../../src/clew/traceables/clew';

function stats(overrides: Partial<StatBlock>): StatBlock {
  return { ...EMPTY_STAT_BLOCK, ...overrides };
}

function baseInput(overrides: Partial<HitInput> = {}): HitInput {
  return {
    cardBasePower: 100,
    cardMergeLevel: 0,
    cardSchool: 'physical',
    cardBaseShape: 'cone',
    characterLevel: 0,
    weaponPhysicalAffinity: 1,
    weaponMagicAffinity: 1,
    weaponWidth: 0.4,
    weaponRange: 150,
    attackerStats: EMPTY_STAT_BLOCK,
    defenderStats: EMPTY_STAT_BLOCK,
    randomRoll: 0.99,
    ...overrides,
  };
}

verifies(
  [
    SwTraceables.SW_007_RESOLVE_HIT_COMBINES_SCALING_MITIGATION_AND_CRIT_INTO_ONE_DAMAGE_NUMBER,
    ConTraceables.CON_001_DAMAGE_NEVER_RESOLVES_BELOW_MIN_DAMAGE,
    ConTraceables.CON_002_GLANCING_AVOIDANCE_CAPS_AT_TWENTY_PERCENT_REDUCTION,
  ] as const,
  () => {
    describe('resolveHit', () => {
      it('scales base power by character level', () => {
        const noLevel = resolveHit(baseInput({ characterLevel: 0 }));
        const withLevel = resolveHit(baseInput({ characterLevel: 10 }));
        expect(withLevel.damage).toBeGreaterThan(noLevel.damage);
        expect(withLevel.damage).toBe(Math.round(scalePower(100, 10)));
      });

      // Was "only when the card school matches the weapon school", which the
      // affinity replaced: an off-school weapon now passes a share of the stat
      // rather than discarding every point of it from all ten slots.
      it('scales the attack bonus by the weapon affinity for the card school', () => {
        const onSchool = resolveHit(
          baseInput({
            cardSchool: 'physical',
            weaponPhysicalAffinity: 1,
            attackerStats: stats({ physicalAttack: 50 }),
          }),
        );
        const offSchool = resolveHit(
          baseInput({
            cardSchool: 'physical',
            weaponPhysicalAffinity: 0.2,
            attackerStats: stats({ physicalAttack: 50 }),
          }),
        );
        const none = resolveHit(
          baseInput({
            cardSchool: 'physical',
            weaponPhysicalAffinity: 0,
            attackerStats: stats({ physicalAttack: 50 }),
          }),
        );

        expect(onSchool.damage).toBeGreaterThan(offSchool.damage);
        expect(offSchool.damage).toBeGreaterThan(none.damage);

        // The bonus is the stat times the affinity, on top of the scaled base —
        // the whole point being that the off-school case is a fraction and not
        // the zero it used to be.
        const base = Math.round(scalePower(100, 0));
        expect(none.damage).toBe(base);
        expect(offSchool.damage).toBe(base + 50 * 0.2);
        expect(onSchool.damage).toBe(base + 50);
      });

      it('reads the affinity belonging to the card school, not the other one', () => {
        const magicCard = resolveHit(
          baseInput({
            cardSchool: 'magical',
            weaponPhysicalAffinity: 1,
            weaponMagicAffinity: 0,
            attackerStats: stats({ magicAttack: 40, physicalAttack: 40 }),
          }),
        );
        expect(magicCard.damage).toBe(Math.round(scalePower(100, 0)));
      });

      // The regression the affinity exists to prevent: the bonus is the
      // attacker's whole stat for the school, from every slot, not the
      // weapon's own contribution to it.
      it('scales the whole attack stat, however the character came by it', () => {
        const gearedUp = resolveHit(
          baseInput({
            cardSchool: 'magical',
            weaponMagicAffinity: 0.2,
            attackerStats: stats({ magicAttack: 100 }),
          }),
        );
        const bare = resolveHit(
          baseInput({
            cardSchool: 'magical',
            weaponMagicAffinity: 0.2,
            attackerStats: stats({ magicAttack: 0 }),
          }),
        );
        expect(gearedUp.damage - bare.damage).toBe(100 * 0.2);
      });

      it('never resolves below MIN_DAMAGE even against overwhelming defense', () => {
        const result = resolveHit(
          baseInput({
            cardBasePower: 1,
            defenderStats: stats({ physicalDef: 100000 }),
          }),
        );
        expect(result.damage).toBeGreaterThanOrEqual(1);
      });

      it('never resolves below MIN_DAMAGE even at a guaranteed crit against overwhelming defense', () => {
        const result = resolveHit(
          baseInput({
            cardBasePower: 1,
            defenderStats: stats({ physicalDef: 100000 }),
            attackerStats: stats({ physicalCrit: 1 }),
            randomRoll: 0,
          }),
        );
        expect(result.damage).toBeGreaterThanOrEqual(1);
      });

      it('caps glancing avoidance at 20% even when defensive stats far exceed any accuracy counter', () => {
        const result = resolveHit(
          baseInput({
            defenderStats: stats({ evasion: 0.9, parry: 0.9 }),
            attackerStats: stats({ accuracy: 0 }),
          }),
        );
        expect(result.glancingFraction).toBe(0.2);
      });

      it('accuracy shrinks effective avoidance below the 20% cap', () => {
        const result = resolveHit(
          baseInput({
            defenderStats: stats({ evasion: 0.1, parry: 0.1 }),
            attackerStats: stats({ accuracy: 10 }),
          }),
        );
        expect(result.glancingFraction).toBeLessThan(0.1);
      });

      it('crits deal more damage than a guaranteed non-crit at the same inputs', () => {
        const crit = resolveHit(
          baseInput({
            attackerStats: stats({ physicalCrit: 1 }),
            randomRoll: 0,
          }),
        );
        const noCrit = resolveHit(
          baseInput({
            attackerStats: stats({ physicalCrit: 0 }),
            randomRoll: 0.99,
          }),
        );
        expect(crit.damage).toBeGreaterThan(noCrit.damage);
        expect(crit.isCrit).toBe(true);
        expect(noCrit.isCrit).toBe(false);
      });
    });
  },
);

verifies(
  SwTraceables.SW_009_RESOLVE_HEAL_SCALES_POWER_BY_LEVEL_AND_HEALING_BOOST,
  () => {
    describe('resolveHeal', () => {
      it('matches the exact formula: (scaledPower + magicAttack) * healingBoost, rounded', () => {
        const healed = resolveHeal({
          cardBasePower: 100,
          characterLevel: 10,
          healerStats: stats({ magicAttack: 20, healingBoost: 1.5 }),
        });
        const expected = Math.round((scalePower(100, 10) + 20) * 1.5);
        expect(healed).toBe(expected);
      });

      it('floors at 1 even for a negative or zero-power heal', () => {
        const healed = resolveHeal({
          cardBasePower: 0,
          characterLevel: 0,
          healerStats: stats({ magicAttack: 0, healingBoost: 0 }),
        });
        expect(healed).toBe(1);
      });
    });
  },
);

verifies(
  SwTraceables.SW_095_A_HEAL_CAST_LANDS_ON_CHARACTERS_CLAMPS_TO_MISSING_HP_AND_STAMPS_NO_COMBAT_CLOCK,
  () => {
    describe('clampHealToMissingHp', () => {
      it('lands a heal smaller than the missing HP in full', () => {
        expect(clampHealToMissingHp(10, 60, 100)).toBe(10);
      });

      it('lands only the missing HP when the heal is larger', () => {
        expect(clampHealToMissingHp(50, 95, 100)).toBe(5);
      });

      it('lands nothing on a character at full health', () => {
        expect(clampHealToMissingHp(50, 100, 100)).toBe(0);
      });

      it('lands nothing on a character already above its maximum', () => {
        expect(clampHealToMissingHp(50, 120, 100)).toBe(0);
      });

      it('never lands a non-positive amount, however small the heal', () => {
        expect(clampHealToMissingHp(0, 60, 100)).toBe(0);
        expect(clampHealToMissingHp(-5, 60, 100)).toBe(0);
      });
    });
  },
);

verifies(
  SwTraceables.SW_085_A_CARD_COOLDOWN_IS_ENFORCED_BY_THE_SERVER_AGAINST_ITS_OWN_CLOCK,
  () => {
    describe('decideCastCooldown', () => {
      const SEC = 1_000_000n;
      /** The grace the gate allows, as micros — mirrors the rule's own constant. */
      const GRACE = 100_000n;
      const now = 10_000n * SEC;

      it('is ready for a card this character has never cast', () => {
        expect(decideCastCooldown(undefined, 6, now)).toEqual({
          kind: 'ready',
        });
      });

      it('is ready when the cooldown is not positive, whatever the stamp', () => {
        // Content may ship a card with no cooldown; that must not read as
        // "cooling for 0s", which would reject every cast of it.
        expect(decideCastCooldown(now, 0, now)).toEqual({ kind: 'ready' });
        expect(decideCastCooldown(now, -1, now)).toEqual({ kind: 'ready' });
      });

      it('is ready once the window has fully elapsed', () => {
        expect(decideCastCooldown(now - 6n * SEC, 6, now)).toEqual({
          kind: 'ready',
        });
      });

      it('is ready exactly at the boundary the grace brings forward', () => {
        // readyAt = last + 6s - grace, and the comparison is >=, so the very
        // first instant that satisfies it must pass.
        const last = now - 6n * SEC + GRACE;
        expect(decideCastCooldown(last, 6, now)).toEqual({ kind: 'ready' });
      });

      it('is ready one microsecond inside the grace', () => {
        const last = now - 6n * SEC + GRACE - 1n;
        expect(decideCastCooldown(last, 6, now)).toEqual({ kind: 'ready' });
      });

      it('is cooling one microsecond before the grace opens', () => {
        const last = now - 6n * SEC + GRACE + 1n;
        const d = decideCastCooldown(last, 6, now);
        expect(d.kind).toBe('cooling');
      });

      it('is cooling for a cast fired immediately after the last one', () => {
        const d = decideCastCooldown(now, 6, now);
        expect(d).toEqual({ kind: 'cooling', remainingSeconds: 5.9 });
      });

      it('reports the remaining time rounded to a tenth, for the message', () => {
        const d = decideCastCooldown(now - 3n * SEC, 6, now);
        // 6s window, 3s elapsed, 0.1s grace -> 2.9s left.
        expect(d).toEqual({ kind: 'cooling', remainingSeconds: 2.9 });
      });

      it('survives the fractional cooldown an f32 column actually yields', () => {
        // 1.6 arrives from SpacetimeDB as 1.600000023841858; an unrounded
        // BigInt() of that times a million throws RangeError, taking the whole
        // cast down rather than gating it.
        const f32 = 1.600000023841858;
        expect(() => decideCastCooldown(now, f32, now)).not.toThrow();
        expect(decideCastCooldown(now - 2n * SEC, f32, now)).toEqual({
          kind: 'ready',
        });
      });

      it('still gates a cooldown shorter than the grace itself', () => {
        // Nothing validates a minimum cooldown in content. Subtracting a flat
        // 100ms grace from a 50ms window would put readyAt at or before the
        // last cast and leave the card ungated altogether.
        const d = decideCastCooldown(now, 0.05, now);
        expect(d.kind).toBe('cooling');
        // Clamped to half the window: ready 25ms on, not immediately.
        expect(decideCastCooldown(now, 0.05, now + 25_000n).kind).toBe('ready');
        expect(decideCastCooldown(now, 0.05, now + 24_000n).kind).toBe(
          'cooling',
        );
      });

      it('holds a spamming client to one cast per window, never two', () => {
        // The grace must not compound: casting as early as it allows, twice,
        // still cannot fit inside a single cooldown.
        const cooldown = 1.2;
        const first = 0n;
        const secondEarliest =
          first + BigInt(Math.round(cooldown * 1_000_000)) - GRACE;
        expect(decideCastCooldown(first, cooldown, secondEarliest).kind).toBe(
          'ready',
        );
        const thirdEarliest =
          secondEarliest + BigInt(Math.round(cooldown * 1_000_000)) - GRACE;
        // Two full windows minus two graces still exceeds one window, so the
        // third cast cannot land inside the first card's own cooldown.
        expect(thirdEarliest - first).toBeGreaterThan(
          BigInt(Math.round(cooldown * 1_000_000)),
        );
      });
    });
  },
);
