// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * rules/enemyAi.ts — enemy aggro/chase/telegraph/reset state-machine decisions.
 * Pure functions: no SpacetimeDB imports, no side effects, no wall-clock reads —
 * "now" and every position/timing value are passed in by the caller (enemyTick
 * in index.ts), which is the only place that reads ctx.timestamp/ctx.db and
 * writes the resulting state back to the Enemy row.
 */

import {
  realizes,
  concerns,
  SwTraceables,
  ConTraceables,
  ArchTraceables,
  SysTraceables,
} from '../../../src/clew/traceables/clew';

// ─── Chase AI tuning ──────────────────────────────────────────────────────────
// The ranges and speeds are server-operator dials in content/config.json now,
// passed in per call rather than read here, so this file stays independent of
// the config file and a test can fix the numbers.
//
// Player move speed lives in rules/stats.ts's computeRaceBase().moveSpeed (1.0,
// a multiplier) combined with the client's base px/s; the configured chase
// speed must always stay under whatever that resolves to (currently 180px/s).
// The config schema cannot enforce that, so content/config.test.ts and
// enemyAi.test.ts assert it for the shipped values instead — see
// docs/ARCHITECTURE.md for why that guarantee is now advisory.

/** The `enemies` block of the server config, as the AI rules consume it. */
export interface EnemyAiTuning {
  aggroRangePx: number;
  attackRangePx: number;
  /** Seconds between single-target swings; read by the tick, not by a decision. */
  basicAttackSeconds: number;
  deaggroRangePx: number;
  chaseSpeedPxPerSec: number;
  resetSpeedPxPerSec: number;
}

export const ENEMY_AI_CHASE_SPEED_NOTE = concerns(
  ConTraceables.CON_003_CHASE_SPEED_IS_ALWAYS_SLOWER_THAN_PLAYER_MOVE_SPEED,
  true,
);

export const RESET_HP_PER_TICK = 10; // HP restored per tick while resetting
export const TICK_SECONDS = 0.5; // enemyTick fires every 500 ms

export function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

/** Step at most `maxStep` px from (fromX,fromY) toward (toX,toY); snaps if closer than that. */
export function moveToward(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  maxStep: number,
) {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist <= maxStep) return { x: toX, y: toY };
  return { x: fromX + (dx / dist) * maxStep, y: fromY + (dy / dist) * maxStep };
}

export interface AggroCandidate {
  characterId: bigint;
  posX: number;
  posY: number;
  alive: boolean;
}

/** Closest alive candidate within the configured aggro range, or null. */
export const findClosestInRange = realizes(
  SwTraceables.SW_010_IDLE_ENEMY_AGGROES_ONTO_CLOSEST_CHARACTER_IN_RANGE,
  function findClosestInRange(
    candidates: readonly AggroCandidate[],
    posX: number,
    posY: number,
    tuning: EnemyAiTuning,
  ): AggroCandidate | null {
    let closest: AggroCandidate | null = null;
    let closestD2 = tuning.aggroRangePx * tuning.aggroRangePx;
    for (const c of candidates) {
      if (!c.alive) continue;
      const d2 = distSq(posX, posY, c.posX, c.posY);
      if (d2 <= closestD2) {
        closest = c;
        closestD2 = d2;
      }
    }
    return closest;
  },
);

/** One row of an enemy's threat ledger, as the re-target decision reads it. */
export interface ThreatRow {
  characterId: bigint;
  threat: number;
}

/**
 * How far ahead of the current target a challenger must be to take the
 * enemy over. The band is the whole point: an enemy re-reads this every
 * 500 ms, and a challenger that only draws level with the held target would
 * swap places with it on every tick — both of them fighting nobody in
 * particular. Above the band the switch is decisive; inside it the held
 * target keeps the enemy.
 */
export const RETARGET_THREAT_BAND = 1.1;

/**
 * How long a taunt's forced target lasts, in seconds.
 *
 * The window is what a taunt buys: while it runs the enemy attacks whoever
 * cast it whatever the ledger says, and only once it closes does the ordinary
 * re-target decision — over a figure a taunt has now written at parity with
 * whoever leads — decide whether the taunter keeps the enemy.
 *
 * It is shorter than the shipped taunt card's own cooldown — 3 s against
 * `stand-firm`'s 6 s — so a client that honours the cooldown leaves the enemy
 * free for as long as it held it. The server enforces no card cooldown:
 * `baseCooldown` is read only by the client, so what actually bounds
 * re-casting here is the MP cost against regen, not the cooldown.
 */
export const TAUNT_FORCED_TARGET_SECONDS = 3;

/**
 * The threat a taunt writes for `casterId` against one enemy: the greatest
 * *damage-earned* threat any other eligible challenger holds on that enemy,
 * or the caster's own standing on that enemy if that is larger — parity with
 * whoever leads, and never above them.
 *
 * Parity is what makes the figure safe to write on every cast. A taunt that
 * put its caster above the leader would hand the next taunt a higher figure to
 * read from, and two taunters trading casts would feed each other without
 * bound — the runaway this rule has already been rewritten twice to stop, first
 * by measuring from `damageThreat` and then by deleting the ceiling that was
 * supposed to bound it. Taking the maximum instead cannot move the highest
 * standing at all: no taunt writes above it, so no later taunt can read a
 * figure an earlier one raised.
 *
 * Measuring the other challengers from `damageThreat` rather than from
 * `threat` keeps that true in the other direction too: a taunt raises
 * `threat` and leaves the damage half alone, so the figure is always what a
 * living fighter has actually dealt rather than what a previous taunt claimed.
 * The caster is excluded from the comparison for the same reason — a tank
 * already leading keeps the lead it has instead of reading it back on every
 * cast.
 *
 * The comparison runs over `eligibleThreatChallengers` — alive, in the
 * enemy's own zone, inside `deaggroRangePx` — so a row held by a character
 * this enemy cannot fight never sets the figure: a dead, departed or
 * unreachable damage dealer holding the top row would otherwise be written
 * into a standing no living fighter can answer, and the enemy would be
 * unwinnable for the rest of its life.
 *
 * The greatest threat is measured from zero — an empty ledger, and a ledger
 * whose rows are all negative, both count as zero — which is the same zero the
 * re-target band measures a held target's threat from, so a taunt aimed at a
 * fight nobody has scored in yet reads as no standing rather than as a
 * negative.
 *
 * The maximum with the caster's own standing is what makes a taunt incapable
 * of costing the caster anything: it raises a row or leaves it alone, and
 * never lowers one. That standing is the caster's `threat`, not its
 * `damageThreat` — a taunt may not undo what an earlier taunt earned it.
 *
 * This figure is only half of what a taunt writes. The forced target is what
 * takes the enemy; the parity figure is what decides whether the taunter still
 * holds it once that window closes.
 */
export const computeTauntThreat = realizes(
  SwTraceables.SW_075_A_TAUNT_SETS_ITS_CASTERS_THREAT_AT_PARITY_WITH_THE_HIGHEST_ELIGIBLE_STANDING_ON_THAT_ENEMY,
  concerns(
    ConTraceables.CON_048_A_TAUNT_NEVER_LOWERS_ITS_CASTERS_THREAT,
    function computeTauntThreat(
      challengers: readonly ThreatChallenger[],
      casterId: bigint,
      enemy: EnemyStance,
      tuning: EnemyAiTuning,
    ): number {
      const casterThreat =
        challengers.find((row) => row.characterId === casterId)?.threat ?? 0;
      const others = eligibleThreatChallengers(
        challengers.filter((row) => row.characterId !== casterId),
        enemy,
        tuning,
      );
      let highest = 0;
      for (const row of others)
        if (row.damageThreat > highest) highest = row.damageThreat;
      return Math.max(highest, casterThreat);
    },
  ),
);

/**
 * The character an enemy already fighting should switch to, or null to keep
 * who it has.
 *
 * Highest threat wins, but only past RETARGET_THREAT_BAND times the current
 * target's own threat; a current target with no row at all counts as zero, so
 * the first character to land damage on a proximity-acquired target takes it.
 * Ties resolve to the first row in input order, and a tie involving the
 * current target never moves the enemy — the band is what makes the answer
 * stable across ticks.
 *
 * The held target's threat is clamped at zero before the band is applied.
 * An item's threatModifier can push a ledger below zero, and a negative
 * multiplied by the band is *smaller* — the comparison would then run
 * backwards and a challenger sitting at zero would take the enemy off a
 * target that is merely in the red.
 */
export const pickThreatTarget = realizes(
  SwTraceables.SW_072_AN_ENGAGED_ENEMY_SWITCHES_TARGET_ONLY_WHEN_A_CHALLENGER_BEATS_THE_HELD_TARGETS_THREAT_BY_TEN_PERCENT,
  function pickThreatTarget(
    threatRows: readonly ThreatRow[],
    currentTargetId: bigint | undefined,
  ): bigint | null {
    if (threatRows.length === 0) return null;

    let best = threatRows[0];
    for (const row of threatRows) if (row.threat > best.threat) best = row;

    const currentThreat = Math.max(
      0,
      threatRows.find((row) => row.characterId === currentTargetId)?.threat ??
        0,
    );
    return best.threat > currentThreat * RETARGET_THREAT_BAND
      ? best.characterId
      : null;
  },
);

/** One threat row plus what is known about who is holding it. */
export interface ThreatChallenger extends ThreatRow {
  /**
   * The part of `threat` this holder earned by dealing damage, with nothing a
   * taunt wrote folded in. The taunt figure measures from this so that taunts
   * cannot feed each other; the re-target band still compares `threat`.
   */
  damageThreat: number;
  posX: number;
  posY: number;
  zoneId: number;
  alive: boolean;
}

/** Where the enemy doing the offering stands: position and zone together. */
export interface EnemyStance {
  posX: number;
  posY: number;
  zoneId: number;
}

/**
 * The subset of challengers that may be offered the enemy: alive, in the
 * enemy's own zone, and within deaggroRangePx of it.
 *
 * The range is the same one `decideChasing` deaggros on, and that is the
 * point. A challenger outside it could take the target and then lose the
 * enemy to that same tick's deaggro check — the enemy would clear its
 * ledger and walk home healing while a character in reach went unfought.
 * Filtering here keeps the decision a comparison over rows that are all
 * reachable, instead of letting the caller's own state machine undo it.
 */
export const eligibleThreatChallengers = realizes(
  SwTraceables.SW_072_AN_ENGAGED_ENEMY_SWITCHES_TARGET_ONLY_WHEN_A_CHALLENGER_BEATS_THE_HELD_TARGETS_THREAT_BY_TEN_PERCENT,
  function eligibleThreatChallengers(
    challengers: readonly ThreatChallenger[],
    enemy: EnemyStance,
    tuning: EnemyAiTuning,
  ): ThreatChallenger[] {
    return challengers.filter((c) => isWithinThreatReach(c, enemy, tuning));
  },
);

/**
 * Whether one character is close enough, and present enough, to take part in
 * this enemy's fight at all: alive, in the enemy's zone, inside
 * `deaggroRangePx`.
 *
 * The held target is measured by this same rule before any challenger is
 * considered. A held target that has been kited out of reach still holds its
 * threat, and judging it eligible-or-not here is what stops that threat from
 * being read as zero — which would hand the enemy to whoever is nearest
 * instead of letting the deaggro that should follow actually happen.
 */
export const isWithinThreatReach = realizes(
  SwTraceables.SW_072_AN_ENGAGED_ENEMY_SWITCHES_TARGET_ONLY_WHEN_A_CHALLENGER_BEATS_THE_HELD_TARGETS_THREAT_BY_TEN_PERCENT,
  function isWithinThreatReach(
    who: { posX: number; posY: number; zoneId: number; alive: boolean },
    enemy: EnemyStance,
    tuning: EnemyAiTuning,
  ): boolean {
    return (
      who.alive &&
      who.zoneId === enemy.zoneId &&
      distSq(enemy.posX, enemy.posY, who.posX, who.posY) <=
        tuning.deaggroRangePx * tuning.deaggroRangePx
    );
  },
);

/**
 * What a taunt's forced target means for the next decision that reads it —
 * the gate every consumer of `enemy.forcedTargetCharacterId` runs.
 *
 * Three outcomes, in the order they are asked:
 *
 * - **past its window** → clear it. The window is the whole claim a taunt has
 *   on an enemy; a target nobody may be forced onto any more is dropped rather
 *   than left to be discovered by a later branch.
 * - **still inside the window and eligible** → it *is* the target, ahead of
 *   proximity and ahead of the threat band alike. Eligibility is
 *   `isWithinThreatReach`, the very predicate
 *   `eligibleThreatChallengers` is built from, so a taunt can only hand an
 *   enemy to somebody that enemy could actually turn on — which is exactly the
 *   objection this gate answers. A blind write would give the enemy to a
 *   character outside the zone or beyond `deaggroRangePx`, and the next tick
 *   would undo it or deaggro on the spot.
 * - **still inside the window but not eligible** → fall through to the
 *   ordinary decision and *keep* it. Ineligibility is often a frame rather
 *   than a refusal — a character stepping out of reach, a spawn not yet
 *   visible — and burning the window on the first one would make a taunt worth
 *   whatever the caster happened to be doing at the instant it landed.
 *
 * `holder` is `null` when the character row is gone: a departed caster is
 * not eligible, so the window runs out on its own rather than being cleared
 * early and re-learned later.
 */
export type ForcedTargetDecision =
  /** No forced target has been set — nothing to use and nothing to clear. */
  | { kind: 'absent' }
  /** The window has closed; the caller drops both columns. */
  | { kind: 'expired' }
  /** Live and eligible: the enemy attacks this character, ahead of every other rule. */
  | { kind: 'force'; characterId: bigint }
  /**
   * Set, unexpired, not eligible right now: the caller proceeds with its own
   * decision and leaves the window alone.
   */
  | { kind: 'keep' };

export const decideForcedTarget = function decideForcedTarget(
  forcedCharacterId: bigint | undefined,
  forcedUntilMicros: bigint | undefined,
  nowMicros: bigint,
  holder: { posX: number; posY: number; zoneId: number; alive: boolean } | null,
  enemy: EnemyStance,
  tuning: EnemyAiTuning,
): ForcedTargetDecision {
  if (forcedCharacterId === undefined) return { kind: 'absent' };
  // Both columns are written together, so an expiry the row never recorded is
  // not an endless window — there is no window left to honour, and an unset
  // one must never be able to hold an enemy forever.
  if (forcedUntilMicros === undefined || nowMicros >= forcedUntilMicros)
    return { kind: 'expired' };
  if (holder === null || !isWithinThreatReach(holder, enemy, tuning))
    return { kind: 'keep' };
  return { kind: 'force', characterId: forcedCharacterId };
};

export type ChasingDecision =
  | { kind: 'targetLost' }
  | { kind: 'deaggro' }
  | { kind: 'inAttackRange' }
  | { kind: 'moveToward'; posX: number; posY: number };

/** Decide what a chasing enemy does this tick, given its live target (or null if it died/vanished). */
export const decideChasing = realizes(
  SwTraceables.SW_011_CHASING_ENEMY_ATTACKS_RESETS_OR_CLOSES_DISTANCE,
  function decideChasing(
    enemyX: number,
    enemyY: number,
    target: { posX: number; posY: number; alive: boolean } | null,
    tuning: EnemyAiTuning,
  ): ChasingDecision {
    if (!target || !target.alive) return { kind: 'targetLost' };

    const d2 = distSq(enemyX, enemyY, target.posX, target.posY);
    if (d2 > tuning.deaggroRangePx * tuning.deaggroRangePx)
      return { kind: 'deaggro' };
    if (d2 <= tuning.attackRangePx * tuning.attackRangePx)
      return { kind: 'inAttackRange' };

    const step = tuning.chaseSpeedPxPerSec * TICK_SECONDS;
    const { x, y } = moveToward(enemyX, enemyY, target.posX, target.posY, step);
    return { kind: 'moveToward', posX: x, posY: y };
  },
);

/**
 * Have `seconds` passed since `sinceUs`? Every timer in this file is this
 * comparison — a telegraph completing, a cast coming off cooldown, a swing
 * coming round — so it is written once rather than three times in whole
 * microseconds.
 */
export function hasElapsed(
  nowUs: bigint,
  sinceUs: bigint,
  seconds: number,
): boolean {
  return nowUs - sinceUs >= BigInt(Math.round(seconds * 1_000_000));
}

/** Has castDurationSeconds elapsed since castStartedAt (both in whole microseconds)? */
export const hasCastElapsed = realizes(
  SwTraceables.SW_012_TELEGRAPHED_CAST_FIRES_ONCE_AFTER_ITS_DURATION_HITTING_EVERYONE_IN_RANGE,
  function hasCastElapsed(
    nowUs: bigint,
    castStartedAtUs: bigint,
    castDurationSeconds: number,
  ): boolean {
    return hasElapsed(nowUs, castStartedAtUs, castDurationSeconds);
  },
);

/**
 * Whether an enemy in reach of its target should swing this tick.
 *
 * An unset clock reads as ready rather than as owing a cadence it never
 * started. In practice an enemy's first act after arriving is the telegraph —
 * `decideCooldown` reports `recast` on its own null clock — so this branch is
 * what keeps a swing from being skipped afterwards, not a first-contact hit.
 */
export const decideBasicAttack = realizes(
  SwTraceables.SW_070_AN_ENEMY_IN_REACH_SWINGS_AT_ITS_OWN_TARGET_ON_ITS_OWN_CADENCE,
  function decideBasicAttack(
    nowUs: bigint,
    lastBasicAttackAtUs: bigint | null,
    basicAttackSeconds: number,
  ): boolean {
    if (lastBasicAttackAtUs === null) return true;
    return hasElapsed(nowUs, lastBasicAttackAtUs, basicAttackSeconds);
  },
);

export type CooldownDecision =
  | { kind: 'targetLost' }
  | { kind: 'reengage' }
  | { kind: 'recast' }
  | { kind: 'wait' };

/** Decide what a cooling-down enemy does this tick. */
export const decideCooldown = realizes(
  SwTraceables.SW_013_COOLDOWN_RECASTS_ON_TIMER_OR_RE_ENGAGES_IF_TARGET_MOVED_OUT_OF_RANGE,
  function decideCooldown(
    enemyX: number,
    enemyY: number,
    target: { posX: number; posY: number; alive: boolean } | null,
    nowUs: bigint,
    lastAttackAtUs: bigint | null,
    attackCooldownSeconds: number,
    tuning: EnemyAiTuning,
  ): CooldownDecision {
    if (!target || !target.alive) return { kind: 'targetLost' };
    if (
      distSq(enemyX, enemyY, target.posX, target.posY) >
      tuning.attackRangePx * tuning.attackRangePx
    ) {
      return { kind: 'reengage' };
    }
    // Never attacked means the cast is ready, not that it waits: this is the
    // state a chasing enemy now arrives in the moment it reaches its target,
    // and the old `wait` would have left it standing there until something
    // else stamped `lastAttackAt`.
    if (lastAttackAtUs === null) return { kind: 'recast' };
    return hasElapsed(nowUs, lastAttackAtUs, attackCooldownSeconds)
      ? { kind: 'recast' }
      : { kind: 'wait' };
  },
);

export type ResettingDecision =
  | {
      kind: 'reaggro';
      posX: number;
      posY: number;
      currentHp: number;
      target: AggroCandidate;
    }
  | { kind: 'arrived'; posX: number; posY: number; currentHp: number }
  | { kind: 'stepping'; posX: number; posY: number; currentHp: number };

/** Decide what a resetting enemy does this tick: walk to spawn, heal, maybe re-aggro. */
export const decideResetting = realizes(
  SwTraceables.SW_014_RESETTING_ENEMY_WALKS_TO_SPAWN_HEALING_AND_CAN_RE_AGGRO,
  function decideResetting(
    enemyX: number,
    enemyY: number,
    spawnX: number,
    spawnY: number,
    currentHp: number,
    maxHp: number,
    candidates: readonly AggroCandidate[],
    tuning: EnemyAiTuning,
  ): ResettingDecision {
    const step = tuning.resetSpeedPxPerSec * TICK_SECONDS;
    const { x, y } = moveToward(enemyX, enemyY, spawnX, spawnY, step);
    const healedHp = Math.min(maxHp, currentHp + RESET_HP_PER_TICK);

    const reAggro = findClosestInRange(candidates, x, y, tuning);
    if (reAggro)
      return {
        kind: 'reaggro',
        posX: x,
        posY: y,
        currentHp: healedHp,
        target: reAggro,
      };
    if (x === spawnX && y === spawnY)
      return { kind: 'arrived', posX: x, posY: y, currentHp: maxHp };
    return { kind: 'stepping', posX: x, posY: y, currentHp: healedHp };
  },
);

// Structural/architecture anchors with no single realizing function of their own.
export const ENEMY_AI_ARCHITECTURE_NOTE = concerns(
  [
    ArchTraceables.ARCH_004_ENEMY_TICK_IS_ONE_SCHEDULED_REDUCER_DRIVING_A_FIVE_STATE_MACHINE,
    SysTraceables.SYS_003_ENEMIES_AGGRO_CHASE_AND_ATTACK_UNDER_SERVER_AUTHORITY,
  ] as const,
  true,
);
