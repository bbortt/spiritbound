// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * rules/combat.ts — hit resolution logic.
 * Pure functions: no SpacetimeDB imports, no side effects.
 *
 * Core design rule (from architect):
 *   HITTING is skill (cursor aim, handled client-side).
 *   MITIGATION is stats (handled here, server-side).
 *
 * This function is only called once the server has confirmed a geometric hit.
 */

import type { StatBlock, DamageSchool, ShapeType } from '../types';
import {
  realizes,
  concerns,
  SwTraceables,
  ConTraceables,
  SysTraceables,
} from '../../../src/clew/traceables/clew';

// ─── Constants ────────────────────────────────────────────────────────────────
// Owned by ability-balancer; live here as named constants (not magic numbers).

/** Level scaling: each character level adds this fraction of base power. */
const LEVEL_SCALING_PER_LEVEL = 0.05; // 5% — placeholder, tune in BALANCE.md

/** Crit damage multiplier. */
const CRIT_MULTIPLIER = 1.5;

/**
 * Maximum evasion/parry/resist reduction as a fraction of damage.
 * Design decision: evasion is a glancing blow (partial), NOT full negation.
 * Low caps prevent feel-bad permadeath moments.
 */
const MAX_GLANCING_REDUCTION = 0.2; // 20% max damage reduction

/** Minimum damage after all mitigations (always deal at least 1). */
const MIN_DAMAGE = 1;

const MICROS_PER_SECOND = 1_000_000;

/**
 * How early a re-cast may arrive and still be honoured.
 *
 * The client starts its own timer when it fires, so the server sees each cast
 * one network hop later; across two casts those hops differ by the jitter
 * between them, and the second can land marginally inside the window. Without
 * slack a player on a jittery link would see honest inputs dropped by a
 * cooldown their own bar showed as finished.
 *
 * 100 ms is well under the shortest shipped cooldown (1.2 s), so the slack can
 * never compound into an extra cast: a client spamming at the limit is still
 * held to one cast per `cooldownSeconds` minus this, never to two.
 */
const CAST_COOLDOWN_GRACE_MICROS = BigInt(100_000);

// ─── Input / Output types ─────────────────────────────────────────────────────

export interface HitInput {
  // Card properties
  cardBasePower: number;
  cardMergeLevel: number; // merge adds EFFECTS not raw power (handled by caller)
  cardSchool: DamageSchool;
  cardBaseShape: ShapeType;

  // Character
  characterLevel: number;

  // Weapon (the main-hand item bends geometry AND routes stats).
  //
  // `weaponSchool` is deliberately absent: it decides what school a bare swing
  // deals, which the caller settles into `cardSchool` before it gets here, and
  // this function no longer gates anything on it.
  /**
   * What share of the attacker's `physicalAttack` / `magicAttack` this weapon
   * lets through, per school. 1.0 is the weapon's own school; a traditional
   * weapon passes a fraction of the other; an exceptional one declares its own
   * pair. Resolved by the caller from the item row — see
   * rules/weaponAffinity.ts.
   */
  weaponPhysicalAffinity: number;
  weaponMagicAffinity: number;
  weaponWidth: number; // higher = wider AoE, lower per-target damage
  weaponRange: number; // bends effective reach of the card

  // Stats
  attackerStats: StatBlock;
  defenderStats: StatBlock;

  // Provided by reducer — ctx.random() must be used inside reducers (deterministic)
  randomRoll: number; // 0..1 from ctx.random(); passed in to keep fn pure
}

export interface HitResult {
  damage: number;
  isCrit: boolean;
  glancingFraction: number; // 0 = clean hit; 0..MAX = partial reduction
  effectiveRange: number; // the weapon's range, unmodified; currently unread
  effectiveWidth: number; // the weapon's width, unmodified; currently unread
}

// ─── Core functions ───────────────────────────────────────────────────────────

/** Scale a card's base power by character level. */
export function scalePower(basePower: number, characterLevel: number): number {
  return basePower * (1 + characterLevel * LEVEL_SCALING_PER_LEVEL);
}

/**
 * Resolve a confirmed hit into final damage and geometry.
 *
 * Caller (reducer) is responsible for:
 *   1. Verifying geometric connection (aim + weapon shape vs target position).
 *   2. Passing ctx.random() as `randomRoll` (reducers must use deterministic RNG).
 *   3. Writing the resulting damage to the target's currentHp.
 */
export const resolveHit = concerns(
  SysTraceables.SYS_002_SERVER_RESOLVES_DAMAGE_CLIENT_ONLY_CONFIRMS_GEOMETRY,
  realizes(
    [
      SwTraceables.SW_007_RESOLVE_HIT_COMBINES_SCALING_MITIGATION_AND_CRIT_INTO_ONE_DAMAGE_NUMBER,
      ConTraceables.CON_001_DAMAGE_NEVER_RESOLVES_BELOW_MIN_DAMAGE,
      ConTraceables.CON_002_GLANCING_AVOIDANCE_CAPS_AT_TWENTY_PERCENT_REDUCTION,
    ] as const,
    function resolveHit(input: HitInput): HitResult {
      const {
        cardBasePower,
        cardSchool,
        cardBaseShape,
        characterLevel,
        weaponPhysicalAffinity,
        weaponMagicAffinity,
        weaponWidth,
        weaponRange,
        attackerStats,
        defenderStats,
        randomRoll,
      } = input;

      // ── 1. Scale base power by character level ───────────────────────────────
      const scaledPower = scalePower(cardBasePower, characterLevel);

      // ── 2. Apply attack bonus, scaled by the weapon's affinity for the school ─
      // The bonus is the attacker's whole attack stat for the card's school —
      // every slot's contribution, not the weapon's share of it — multiplied by
      // how much of that school this weapon carries.
      //
      // It used to be a boolean: a card whose school did not match the weapon's
      // got nothing at all. That read as "the wrong weapon helps you less" and
      // behaved as "the wrong weapon cancels your build", because the gear that
      // raised magicAttack was in nine other slots and the main-hand threw all
      // of it away. A fraction says the intended thing instead, and lets an
      // exceptional weapon be good at both without being two items.
      const affinity =
        cardSchool === 'physical'
          ? weaponPhysicalAffinity
          : weaponMagicAffinity;
      const schoolAttack =
        cardSchool === 'physical'
          ? attackerStats.physicalAttack
          : attackerStats.magicAttack;
      const attackBonus = Math.max(0, affinity) * schoolAttack;

      let rawDamage = scaledPower + attackBonus;

      // ── 3. Flat defense mitigation ────────────────────────────────────────────
      const defense =
        cardSchool === 'physical'
          ? defenderStats.physicalDef
          : defenderStats.magicDef;
      rawDamage = Math.max(MIN_DAMAGE, rawDamage - defense);

      // ── 4. Avoidance (glancing blow — partial reduction, never full negation) ─
      // Accuracy counters evasion/parry (physical) or magic_resist (magical).
      const rawAvoidance =
        cardSchool === 'physical'
          ? (defenderStats.evasion + defenderStats.parry) / 2
          : defenderStats.magicResist;
      const accuracyStat =
        cardSchool === 'physical'
          ? attackerStats.accuracy
          : attackerStats.magicAccuracy;

      // Higher accuracy shrinks effective avoidance
      const effectiveAvoidance = Math.max(
        0,
        rawAvoidance - accuracyStat * 0.002,
      );
      const glancingFraction = Math.min(
        MAX_GLANCING_REDUCTION,
        effectiveAvoidance,
      );
      const damageAfterAvoid = rawDamage * (1 - glancingFraction);

      // ── 5. Crit ───────────────────────────────────────────────────────────────
      const critChance =
        cardSchool === 'physical'
          ? attackerStats.physicalCrit
          : attackerStats.magicCrit;
      const isCrit = randomRoll < critChance;
      const finalDamage = Math.max(
        MIN_DAMAGE,
        Math.round(
          isCrit ? damageAfterAvoid * CRIT_MULTIPLIER : damageAfterAvoid,
        ),
      );

      // ── 6. Weapon geometry is echoed, not applied ─────────────────────────────
      // effectiveRange/effectiveWidth are the weapon's own values passed straight
      // through. Nothing bends them and no caller reads them yet — damage above
      // never sees geometry, and the client alone confirms who was hit.
      // Balance rule: wide weapons are weaker (lower attackBonus), so a wide+strong
      // weapon is impossible by item-balancer constraints — the geometry is the tradeoff.
      return {
        damage: finalDamage,
        isCrit,
        glancingFraction,
        effectiveRange: weaponRange,
        effectiveWidth: weaponWidth,
      };
    },
  ),
);

// ─── Healing (parallel to resolveHit) ────────────────────────────────────────

export interface HealInput {
  cardBasePower: number;
  characterLevel: number;
  healerStats: StatBlock;
}

/**
 * Compute final healing output.
 * Healing reads magicAttack × healingBoost (Aion-style).
 */
export const resolveHeal = realizes(
  SwTraceables.SW_009_RESOLVE_HEAL_SCALES_POWER_BY_LEVEL_AND_HEALING_BOOST,
  function resolveHeal(input: HealInput): number {
    const { cardBasePower, characterLevel, healerStats } = input;
    const scaledPower = scalePower(cardBasePower, characterLevel);
    const healed =
      (scaledPower + healerStats.magicAttack) * healerStats.healingBoost;
    return Math.round(Math.max(1, healed));
  },
);

/**
 * How much of a resolved heal actually lands on a target holding `currentHp`
 * of `maxHp`.
 *
 * The result is never negative: a target already at or above its maximum —
 * which a ward raising `maxHp` can leave a row briefly at — receives nothing,
 * so the write this feeds can never carry `currentHp` past `maxHp`.
 */
export const clampHealToMissingHp = realizes(
  SwTraceables.SW_095_A_HEAL_CAST_LANDS_ON_CHARACTERS_CLAMPS_TO_MISSING_HP_AND_STAMPS_NO_COMBAT_CLOCK,
  function clampHealToMissingHp(
    amount: number,
    currentHp: number,
    maxHp: number,
  ): number {
    const missingHp = maxHp - currentHp;
    if (!(missingHp > 0)) return 0;
    return Math.max(0, Math.min(amount, missingHp));
  },
);

// ─── Cast cooldown ───────────────────────────────────────────────────────────

export type CastCooldownDecision =
  /** Nothing bars the cast; stamp `lastCastAt` and go on. */
  | { kind: 'ready' }
  /** Still cooling. `remainingSeconds` is for the rejection message only. */
  | { kind: 'cooling'; remainingSeconds: number };

/**
 * Whether a character may fire a card again yet.
 *
 * `lastCastMicros` is `undefined` for a card this character has never cast,
 * which is ready rather than an error — the row is written by the first cast,
 * so an absent row is the ordinary first-use case and not a lost one.
 *
 * A non-positive `cooldownSeconds` is always ready: content is free to ship a
 * card with no cooldown, and that must not read as "cooling for 0 s".
 */
export const decideCastCooldown = realizes(
  SwTraceables.SW_085_A_CARD_COOLDOWN_IS_ENFORCED_BY_THE_SERVER_AGAINST_ITS_OWN_CLOCK,
  function decideCastCooldown(
    lastCastMicros: bigint | undefined,
    cooldownSeconds: number,
    nowMicros: bigint,
  ): CastCooldownDecision {
    if (lastCastMicros === undefined || !(cooldownSeconds > 0))
      return { kind: 'ready' };
    // Rounded, not truncated: cooldownSeconds is an f32 column, so 1.6 arrives
    // as 1.600000023841858 and BigInt() would throw on the fraction.
    const window = BigInt(Math.round(cooldownSeconds * MICROS_PER_SECOND));
    // Never let the grace reach the window itself. Content is not validated for
    // a minimum cooldown, and a card at or under 100 ms would otherwise get a
    // readyAt at or before its own last cast — ungated entirely, which is the
    // one outcome this function exists to prevent. Half the window keeps a
    // short cooldown gated in proportion rather than exempting it.
    const grace =
      window / 2n < CAST_COOLDOWN_GRACE_MICROS
        ? window / 2n
        : CAST_COOLDOWN_GRACE_MICROS;
    const readyAt = lastCastMicros + window - grace;
    if (nowMicros >= readyAt) return { kind: 'ready' };
    return {
      kind: 'cooling',
      // Rounded *up* to a tenth: a rejection 20 ms from ready would otherwise
      // read "still cooling for 0s", which is the same nonsense the
      // non-positive-cooldown guard above exists to avoid. Never reports 0.
      remainingSeconds:
        Math.ceil(Number(readyAt - nowMicros) / (MICROS_PER_SECOND / 10)) / 10,
    };
  },
);
