// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, it, expect } from 'vitest';
import {
  distSq,
  moveToward,
  findClosestInRange,
  decideChasing,
  hasCastElapsed,
  decideCooldown,
  decideBasicAttack,
  decideResetting,
  pickThreatTarget,
  computeTauntThreat,
  eligibleThreatChallengers,
  isWithinThreatReach,
  RETARGET_THREAT_BAND,
  TAUNT_FORCED_TARGET_SECONDS,
  decideForcedTarget,
  RESET_HP_PER_TICK,
  type AggroCandidate,
  type EnemyAiTuning,
  type EnemyStance,
  type ThreatChallenger,
  type ThreatRow,
} from './enemyAi';
import { loadConfig } from '../../../content/configLoader';
import {
  verifies,
  SwTraceables,
  ConTraceables,
} from '../../../src/clew/traceables/clew';

/**
 * The AI ranges and speeds are server-operator dials now, so the
 * tests read the shipped config rather than constants that no longer exist.
 */
const TUNING: EnemyAiTuning = loadConfig().enemies;
const AGGRO_RANGE = TUNING.aggroRangePx;
const ATTACK_RANGE = TUNING.attackRangePx;
const DEAGGRO_RANGE = TUNING.deaggroRangePx;
const RESET_SPEED = TUNING.resetSpeedPxPerSec;

function candidate(
  id: bigint,
  x: number,
  y: number,
  alive = true,
): AggroCandidate {
  return { characterId: id, posX: x, posY: y, alive };
}

verifies(
  SwTraceables.SW_010_IDLE_ENEMY_AGGROES_ONTO_CLOSEST_CHARACTER_IN_RANGE,
  () => {
    describe('findClosestInRange', () => {
      it('picks the nearest alive candidate strictly within AGGRO_RANGE', () => {
        const near = candidate(1n, 50, 0);
        const far = candidate(2n, 200, 0);
        const result = findClosestInRange([far, near], 0, 0, TUNING);
        expect(result?.characterId).toBe(1n);
      });

      it('ignores a candidate beyond AGGRO_RANGE', () => {
        const outOfRange = candidate(1n, AGGRO_RANGE + 50, 0);
        expect(findClosestInRange([outOfRange], 0, 0, TUNING)).toBeNull();
      });

      it('ignores dead candidates', () => {
        const dead = candidate(1n, 10, 0, false);
        expect(findClosestInRange([dead], 0, 0, TUNING)).toBeNull();
      });

      it('returns null when no candidates are given', () => {
        expect(findClosestInRange([], 0, 0, TUNING)).toBeNull();
      });

      it('accepts a candidate exactly at the AGGRO_RANGE boundary', () => {
        const atBoundary = candidate(1n, AGGRO_RANGE, 0);
        expect(
          findClosestInRange([atBoundary], 0, 0, TUNING)?.characterId,
        ).toBe(1n);
      });
    });
  },
);

verifies(
  SwTraceables.SW_011_CHASING_ENEMY_ATTACKS_RESETS_OR_CLOSES_DISTANCE,
  () => {
    describe('decideChasing', () => {
      it('reports targetLost when the target is null', () => {
        expect(decideChasing(0, 0, null, TUNING).kind).toBe('targetLost');
      });

      it('reports targetLost when the target is dead', () => {
        expect(
          decideChasing(0, 0, { posX: 10, posY: 0, alive: false }, TUNING).kind,
        ).toBe('targetLost');
      });

      it('reports deaggro when the target is beyond DEAGGRO_RANGE', () => {
        const decision = decideChasing(
          0,
          0,
          {
            posX: DEAGGRO_RANGE + 1,
            posY: 0,
            alive: true,
          },
          TUNING,
        );
        expect(decision.kind).toBe('deaggro');
      });

      it('reports inAttackRange when within ATTACK_RANGE', () => {
        const decision = decideChasing(
          0,
          0,
          {
            posX: ATTACK_RANGE - 1,
            posY: 0,
            alive: true,
          },
          TUNING,
        );
        expect(decision.kind).toBe('inAttackRange');
      });

      it('moves toward the target when between ATTACK_RANGE and DEAGGRO_RANGE', () => {
        const decision = decideChasing(
          0,
          0,
          {
            posX: ATTACK_RANGE + 100,
            posY: 0,
            alive: true,
          },
          TUNING,
        );
        expect(decision.kind).toBe('moveToward');
        if (decision.kind === 'moveToward') {
          expect(decision.posX).toBeGreaterThan(0);
          expect(decision.posX).toBeLessThan(ATTACK_RANGE + 100);
        }
      });
    });
  },
);

verifies(
  SwTraceables.SW_012_TELEGRAPHED_CAST_FIRES_ONCE_AFTER_ITS_DURATION_HITTING_EVERYONE_IN_RANGE,
  () => {
    describe('hasCastElapsed', () => {
      it('is false before the cast duration has elapsed', () => {
        expect(hasCastElapsed(1_000_000n, 0n, 2.0)).toBe(false);
      });

      it('is true once the cast duration has elapsed', () => {
        expect(hasCastElapsed(2_000_000n, 0n, 2.0)).toBe(true);
      });
    });
  },
);

verifies(
  SwTraceables.SW_013_COOLDOWN_RECASTS_ON_TIMER_OR_RE_ENGAGES_IF_TARGET_MOVED_OUT_OF_RANGE,
  () => {
    describe('decideCooldown', () => {
      it('reports targetLost when the target is null or dead', () => {
        expect(decideCooldown(0, 0, null, 0n, null, 1, TUNING).kind).toBe(
          'targetLost',
        );
        expect(
          decideCooldown(
            0,
            0,
            { posX: 0, posY: 0, alive: false },
            0n,
            null,
            1,
            TUNING,
          ).kind,
        ).toBe('targetLost');
      });

      it('reports reengage when the target moved beyond ATTACK_RANGE', () => {
        const decision = decideCooldown(
          0,
          0,
          { posX: ATTACK_RANGE + 1, posY: 0, alive: true },
          0n,
          null,
          1,
          TUNING,
        );
        expect(decision.kind).toBe('reengage');
      });

      it('reports wait while still in range and the cooldown has not elapsed', () => {
        const decision = decideCooldown(
          0,
          0,
          { posX: 10, posY: 0, alive: true },
          1_000_000n,
          0n,
          3.0,
          TUNING,
        );
        expect(decision.kind).toBe('wait');
      });

      it('reports recast once the attack cooldown has elapsed', () => {
        const decision = decideCooldown(
          0,
          0,
          { posX: 10, posY: 0, alive: true },
          3_000_000n,
          0n,
          3.0,
          TUNING,
        );
        expect(decision.kind).toBe('recast');
      });

      // An enemy that has never attacked is now the state a chasing one arrives
      // in: `inAttackRange` routes to `cooldown` rather than straight to
      // `casting`, so a null clock has to read as ready or the mob would stand
      // in reach doing nothing until something else stamped it.
      it('reports recast when it has never attacked', () => {
        const decision = decideCooldown(
          0,
          0,
          { posX: 10, posY: 0, alive: true },
          0n,
          null,
          3.0,
          TUNING,
        );
        expect(decision.kind).toBe('recast');
      });
    });
  },
);

verifies(
  SwTraceables.SW_070_AN_ENEMY_IN_REACH_SWINGS_AT_ITS_OWN_TARGET_ON_ITS_OWN_CADENCE,
  () => {
    describe('decideBasicAttack', () => {
      it('swings immediately when it has never swung', () => {
        expect(decideBasicAttack(0n, null, 1.2)).toBe(true);
      });

      it('waits inside the cadence', () => {
        expect(decideBasicAttack(1_100_000n, 0n, 1.2)).toBe(false);
      });

      it('swings on the cadence and past it', () => {
        expect(decideBasicAttack(1_200_000n, 0n, 1.2)).toBe(true);
        expect(decideBasicAttack(5_000_000n, 0n, 1.2)).toBe(true);
      });

      // The clocks are independent, which is the point: a cadence shorter than
      // the cast cooldown means swings land between casts rather than instead
      // of them. Asserted against the shipped numbers because that relationship
      // is what makes the swing "the thing that happens while nothing special
      // is happening".
      it('is shipped faster than the seeded cast cooldown', () => {
        expect(TUNING.basicAttackSeconds).toBeLessThan(3.0);
      });
    });
  },
);

verifies(
  SwTraceables.SW_014_RESETTING_ENEMY_WALKS_TO_SPAWN_HEALING_AND_CAN_RE_AGGRO,
  () => {
    describe('decideResetting', () => {
      it('steps toward spawn and heals when nothing re-aggroes', () => {
        const decision = decideResetting(100, 0, 0, 0, 50, 100, [], TUNING);
        expect(decision.kind).toBe('stepping');
        if (decision.kind !== 'reaggro') {
          expect(decision.currentHp).toBeGreaterThan(50);
          expect(decision.currentHp).toBeLessThanOrEqual(
            50 + RESET_HP_PER_TICK,
          );
        }
      });

      it('reports arrived at full HP once it reaches its exact spawn position', () => {
        const step = RESET_SPEED * 0.5; // TICK_SECONDS
        const decision = decideResetting(step, 0, 0, 0, 90, 100, [], TUNING);
        expect(decision.kind).toBe('arrived');
        if (decision.kind === 'arrived') expect(decision.currentHp).toBe(100);
      });

      it('re-aggroes mid-reset if a candidate comes into range', () => {
        const target = candidate(9n, 100, 0);
        const decision = decideResetting(
          100,
          0,
          0,
          0,
          50,
          100,
          [target],
          TUNING,
        );
        expect(decision.kind).toBe('reaggro');
        if (decision.kind === 'reaggro')
          expect(decision.target.characterId).toBe(9n);
      });

      it('never heals past maxHp', () => {
        const decision = decideResetting(100, 0, 0, 0, 100, 100, [], TUNING);
        expect(decision.currentHp).toBeLessThanOrEqual(100);
      });
    });
  },
);

function threat(characterId: bigint, amount: number): ThreatRow {
  return { characterId, threat: amount };
}

verifies(
  SwTraceables.SW_072_AN_ENGAGED_ENEMY_SWITCHES_TARGET_ONLY_WHEN_A_CHALLENGER_BEATS_THE_HELD_TARGETS_THREAT_BY_TEN_PERCENT,
  () => {
    describe('pickThreatTarget', () => {
      it('ships the band at ten percent over the held target', () => {
        expect(RETARGET_THREAT_BAND).toBe(1.1);
      });

      it('returns null when the enemy has no threat rows at all', () => {
        expect(pickThreatTarget([], 1n)).toBeNull();
        expect(pickThreatTarget([], undefined)).toBeNull();
      });

      it('keeps the held target while the challenger is below the band', () => {
        expect(
          pickThreatTarget([threat(1n, 100), threat(2n, 105)], 1n),
        ).toBeNull();
      });

      it('does not switch at exactly the band', () => {
        expect(
          pickThreatTarget([threat(1n, 100), threat(2n, 110)], 1n),
        ).toBeNull();
      });

      it('switches once the challenger is past the band', () => {
        expect(pickThreatTarget([threat(1n, 100), threat(2n, 111)], 1n)).toBe(
          2n,
        );
      });

      it('takes the enemy from a held target that has no threat row', () => {
        // No row reads as zero threat, so the first damage to land wins —
        // including a hit too small to survive a band measured against a
        // real number rather than against zero.
        expect(pickThreatTarget([threat(1n, 0.5)], 9n)).toBe(1n);
        expect(pickThreatTarget([threat(1n, 0)], 9n)).toBeNull();
      });

      it('picks the highest threat whatever order the rows arrive in', () => {
        expect(pickThreatTarget([threat(1n, 10), threat(2n, 500)], 1n)).toBe(
          2n,
        );
        expect(pickThreatTarget([threat(2n, 500), threat(1n, 10)], 1n)).toBe(
          2n,
        );
      });

      it('breaks a tie at the top by input order', () => {
        const rows = [threat(2n, 300), threat(3n, 300), threat(1n, 10)];
        expect(pickThreatTarget(rows, 1n)).toBe(2n);
      });

      it('never moves on a tie that includes the held target', () => {
        expect(
          pickThreatTarget([threat(1n, 300), threat(2n, 300)], 1n),
        ).toBeNull();
        expect(
          pickThreatTarget([threat(2n, 300), threat(1n, 300)], 1n),
        ).toBeNull();
      });

      it('keeps the held target when it holds the highest threat itself', () => {
        expect(
          pickThreatTarget([threat(2n, 100), threat(1n, 900)], 1n),
        ).toBeNull();
      });

      it('measures the band against the held target, not against zero', () => {
        expect(pickThreatTarget([threat(2n, 50)], 1n)).toBe(2n);
        expect(
          pickThreatTarget([threat(1n, 49), threat(2n, 50)], 1n),
        ).toBeNull();
      });

      it('measures the band against zero when the held target is negative', () => {
        // A negative held threat times the band is smaller still, so without
        // the clamp the comparison runs backwards and a challenger sitting at
        // zero takes an enemy off a target that is merely in the red.
        expect(
          pickThreatTarget([threat(1n, -50), threat(2n, 0)], 1n),
        ).toBeNull();
        expect(
          pickThreatTarget([threat(1n, -50), threat(2n, -10)], 1n),
        ).toBeNull();
      });

      it('still hands the enemy to real threat over a negative held target', () => {
        expect(pickThreatTarget([threat(1n, -50), threat(2n, 10)], 1n)).toBe(
          2n,
        );
      });
    });
  },
);

/** A challenger row with a position, ready to be tested against a stance. */
function threatChallenger(
  characterId: bigint,
  posX: number,
  posY: number,
  overrides: Partial<ThreatChallenger> = {},
): ThreatChallenger {
  const threat = overrides.threat ?? 100;
  return {
    characterId,
    threat,
    // Every fixture written before threat and damage threat were separated
    // meant one standing, so default the damage half to it; a case that cares
    // about the difference overrides them apart.
    damageThreat: threat,
    posX,
    posY,
    zoneId: 1,
    alive: true,
    ...overrides,
  };
}

const STANCE: EnemyStance = { posX: 0, posY: 0, zoneId: 1 };

verifies(
  SwTraceables.SW_072_AN_ENGAGED_ENEMY_SWITCHES_TARGET_ONLY_WHEN_A_CHALLENGER_BEATS_THE_HELD_TARGETS_THREAT_BY_TEN_PERCENT,
  () => {
    describe('eligibleThreatChallengers', () => {
      it('keeps a challenger that is alive, in the enemy’s zone and in reach', () => {
        const eligible = threatChallenger(1n, DEAGGRO_RANGE / 2, 0);
        expect(eligibleThreatChallengers([eligible], STANCE, TUNING)).toEqual([
          eligible,
        ]);
      });

      it('drops a challenger that is no longer alive', () => {
        const dead = threatChallenger(1n, 10, 0, { alive: false });
        expect(eligibleThreatChallengers([dead], STANCE, TUNING)).toEqual([]);
      });

      it('drops a challenger standing in another zone', () => {
        const elsewhere = threatChallenger(1n, 10, 0, { zoneId: 2 });
        expect(eligibleThreatChallengers([elsewhere], STANCE, TUNING)).toEqual(
          [],
        );
      });

      it('drops a challenger standing beyond deaggroRangePx', () => {
        const outOfReach = threatChallenger(1n, DEAGGRO_RANGE + 1, 0);
        expect(eligibleThreatChallengers([outOfReach], STANCE, TUNING)).toEqual(
          [],
        );
      });

      it('keeps a challenger standing exactly at deaggroRangePx', () => {
        const atReach = threatChallenger(1n, DEAGGRO_RANGE, 0);
        expect(eligibleThreatChallengers([atReach], STANCE, TUNING)).toEqual([
          atReach,
        ]);
      });

      it('keeps input order, which is what breaks a tie', () => {
        const first = threatChallenger(2n, 5, 0);
        const second = threatChallenger(3n, 6, 0);
        expect(
          eligibleThreatChallengers([first, second], STANCE, TUNING).map(
            (c) => c.characterId,
          ),
        ).toEqual([2n, 3n]);
      });
    });

    describe('isWithinThreatReach', () => {
      it('admits a living character in the zone and inside the range', () => {
        const held = threatChallenger(1n, DEAGGRO_RANGE / 2, 0);
        expect(isWithinThreatReach(held, STANCE, TUNING)).toBe(true);
      });

      it('admits a character standing exactly at deaggroRangePx', () => {
        const held = threatChallenger(1n, DEAGGRO_RANGE, 0);
        expect(isWithinThreatReach(held, STANCE, TUNING)).toBe(true);
      });

      it('rejects a held target kited one pixel past deaggroRangePx', () => {
        const kited = threatChallenger(1n, DEAGGRO_RANGE + 1, 0);
        expect(isWithinThreatReach(kited, STANCE, TUNING)).toBe(false);
      });

      it('rejects a held target that has left the enemy’s zone', () => {
        const elsewhere = threatChallenger(1n, 10, 0, { zoneId: 2 });
        expect(isWithinThreatReach(elsewhere, STANCE, TUNING)).toBe(false);
      });

      it('rejects a held target that is no longer alive', () => {
        const dead = threatChallenger(1n, 10, 0, { alive: false });
        expect(isWithinThreatReach(dead, STANCE, TUNING)).toBe(false);
      });

      it('agrees with the filter it backs, challenger by challenger', () => {
        const candidates = [
          threatChallenger(1n, 10, 0),
          threatChallenger(2n, DEAGGRO_RANGE + 1, 0),
          threatChallenger(3n, 10, 0, { zoneId: 2 }),
          threatChallenger(4n, 10, 0, { alive: false }),
        ];
        expect(
          candidates.filter((c) => isWithinThreatReach(c, STANCE, TUNING)),
        ).toEqual(eligibleThreatChallengers(candidates, STANCE, TUNING));
      });
    });
  },
);

verifies(
  [
    SwTraceables.SW_075_A_TAUNT_SETS_ITS_CASTERS_THREAT_AT_PARITY_WITH_THE_HIGHEST_ELIGIBLE_STANDING_ON_THAT_ENEMY,
    ConTraceables.CON_048_A_TAUNT_NEVER_LOWERS_ITS_CASTERS_THREAT,
  ],
  () => {
    describe('computeTauntThreat', () => {
      const CASTER = 1n;
      const OTHER = 2n;
      const DEAD = 3n;
      const FAR = 4n;

      /** One challenger, standing close enough to the enemy to be eligible. */
      const row = (
        characterId: bigint,
        threat: number,
        overrides: Partial<ThreatChallenger> = {},
      ): ThreatChallenger =>
        threatChallenger(characterId, 10, 0, { threat, ...overrides });

      const taunt = (challengers: readonly ThreatChallenger[]): number =>
        computeTauntThreat(challengers, CASTER, STANCE, TUNING);

      it('reads an empty ledger as zero — nothing has been scored yet', () => {
        expect(taunt([])).toBe(0);
      });

      it('puts the caster level with the standing another character holds', () => {
        expect(taunt([row(CASTER, 40), row(OTHER, 100)])).toBeCloseTo(100, 6);
      });

      it('leaves a caster that already leads exactly where it was', () => {
        // The caster is never offered to itself: a taunt puts you above
        // everyone else, not above you, so re-casting cannot compound the
        // lead the way a card with no enforced cooldown once could.
        expect(taunt([row(CASTER, 100), row(OTHER, 10)])).toBeCloseTo(100, 6);
      });

      it('leaves a tie level, which is what makes the figure idempotent', () => {
        expect(taunt([row(OTHER, 100), row(CASTER, 100)])).toBeCloseTo(100, 6);
      });

      it('counts a caster with no row at all as holding nothing', () => {
        expect(taunt([row(OTHER, 50)])).toBeCloseTo(50, 6);
      });

      it('ignores a dead character holding the highest row', () => {
        const challengers = [
          row(CASTER, 40),
          row(DEAD, 1000, { alive: false }),
        ];
        expect(taunt(challengers)).toBeCloseTo(40, 6);
      });

      it('ignores a character out of the enemy’s reach holding the highest row', () => {
        const challengers = [
          row(CASTER, 40),
          row(FAR, 1000, { posX: DEAGGRO_RANGE + 1 }),
        ];
        expect(taunt(challengers)).toBeCloseTo(40, 6);
      });

      it('ignores a character in another zone holding the highest row', () => {
        const challengers = [row(CASTER, 40), row(OTHER, 1000, { zoneId: 2 })];
        expect(taunt(challengers)).toBeCloseTo(40, 6);
      });

      it('reads a ledger whose rows are all negative as zero', () => {
        expect(taunt([row(CASTER, -30), row(OTHER, -10)])).toBe(0);
      });

      it('never returns less than the caster already holds', () => {
        const cases: ThreatChallenger[][] = [
          [],
          [row(CASTER, 100)],
          [row(CASTER, 100), row(OTHER, 10)],
          [row(CASTER, 40), row(OTHER, 100)],
          [row(OTHER, 100), row(CASTER, 100)],
          [row(OTHER, 50)],
          [row(CASTER, -30), row(OTHER, -10)],
          [row(CASTER, 40), row(DEAD, 1000, { alive: false })],
        ];
        for (const challengers of cases) {
          const held =
            challengers.find((r) => r.characterId === CASTER)?.threat ?? 0;
          expect(taunt(challengers)).toBeGreaterThanOrEqual(held);
        }
      });

      it('never writes above the standing it measured', () => {
        // Parity, not a multiplier: the figure is bounded by what the enemy's
        // other fighters have already earned, so no taunt can move the highest
        // standing on the enemy at all — which is what stops two taunters
        // feeding each other a higher figure on every cast.
        const cases: ThreatChallenger[][] = [
          [],
          [row(OTHER, 7), row(CASTER, 3)],
          [row(OTHER, 100)],
          [row(OTHER, 100), row(5n, 40)],
          [row(CASTER, 40), row(OTHER, 100)],
        ];
        for (const challengers of cases) {
          const highestDamage = Math.max(
            0,
            ...challengers
              .filter((r) => r.characterId !== CASTER)
              .map((r) => r.damageThreat),
          );
          const ceiling = Math.max(
            highestDamage,
            ...challengers.map((r) => r.threat),
          );
          expect(taunt(challengers)).toBeLessThanOrEqual(ceiling);
        }
      });

      it('leaves the taunter level with the damage leader, so the taunt sticks', () => {
        // The forced target takes the enemy; this figure is what decides
        // whether the taunter still holds it once the window closes. Level
        // with the damage leader, and the band asks a challenger for a strict
        // ten percent beat — so nothing moves until damage actually pulls
        // ahead, and the moment it does the band hands the enemy back.
        const figure = taunt([
          row(CASTER, 0, { damageThreat: 100 }),
          row(OTHER, 100),
        ]);
        expect(figure).toBeCloseTo(100, 6);

        const held = [
          { characterId: CASTER, threat: figure },
          { characterId: OTHER, threat: 100 },
        ];
        expect(pickThreatTarget(held, CASTER)).toBeNull();
        expect(
          pickThreatTarget(
            [
              { characterId: CASTER, threat: figure },
              { characterId: OTHER, threat: 100 * RETARGET_THREAT_BAND + 1 },
            ],
            CASTER,
          ),
        ).toBe(OTHER);
      });

      it('measures a challenger by damage, not by what a taunt gave it', () => {
        // OTHER holds 1000 standing but earned only 100 of it by dealing
        // damage, so the figure is 100 and not 1000.
        expect(taunt([row(OTHER, 1000, { damageThreat: 100 })])).toBeCloseTo(
          100,
          6,
        );
      });

      it('cannot be compounded by two taunters trading casts', () => {
        // Parity is the reason. Each cast writes level with the other's
        // damage half, which no taunt ever moves, so the exchange has a fixed
        // point from the first cast rather than a growth curve — A settles on
        // B's damage and B on A's, however many casts they trade, and neither
        // write can raise the figure the next one reads.
        let a = row(CASTER, 0, { damageThreat: 50 });
        let b = row(OTHER, 0, { damageThreat: 80 });
        for (let cast = 0; cast < 100; cast++) {
          a = {
            ...a,
            threat: computeTauntThreat([a, b], CASTER, STANCE, TUNING),
          };
          b = {
            ...b,
            threat: computeTauntThreat([b, a], OTHER, STANCE, TUNING),
          };
        }
        expect(a.threat).toBeCloseTo(80, 6);
        expect(b.threat).toBeCloseTo(50, 6);
        expect(
          pickThreatTarget(
            [
              { characterId: CASTER, threat: a.threat },
              { characterId: OTHER, threat: b.threat },
            ],
            OTHER,
          ),
        ).toBe(CASTER);
      });

      it('raises the caster to its own standing, taunt-earned or not', () => {
        // The maximum is against the caster's `threat`, not its damage half,
        // so a taunt can never undo what an earlier one earned it.
        expect(
          taunt([row(CASTER, 500, { damageThreat: 0 }), row(OTHER, 100)]),
        ).toBe(500);
      });
    });
  },
);

describe("decideForcedTarget — the gate on a taunt's forced target", () => {
  const CASTER = 1n;
  const ENEMY: EnemyStance = { posX: 0, posY: 0, zoneId: 1 };
  const NOW = 1_000_000n;
  const WINDOW = BigInt(TAUNT_FORCED_TARGET_SECONDS * 1_000_000);

  const holder = (
    overrides: Partial<{
      posX: number;
      posY: number;
      zoneId: number;
      alive: boolean;
    }> = {},
  ) => ({ posX: 10, posY: 0, zoneId: 1, alive: true, ...overrides });

  const decide = (
    id: bigint | undefined,
    until: bigint | undefined,
    now: bigint,
    who: ReturnType<typeof holder> | null,
  ) => decideForcedTarget(id, until, now, who, ENEMY, TUNING);

  it('has nothing to say about an enemy no taunt has touched', () => {
    expect(decide(undefined, undefined, NOW, holder())).toEqual({
      kind: 'absent',
    });
  });

  it('clears a window that has run out, at the instant it runs out', () => {
    expect(decide(CASTER, NOW, NOW, holder())).toEqual({ kind: 'expired' });
    expect(decide(CASTER, NOW - 1n, NOW, holder())).toEqual({
      kind: 'expired',
    });
    expect(decide(CASTER, NOW + WINDOW, NOW, holder())).not.toEqual({
      kind: 'expired',
    });
  });

  it('clears a window the row never recorded rather than holding forever', () => {
    expect(decide(CASTER, undefined, NOW, holder())).toEqual({
      kind: 'expired',
    });
  });

  it('names the caster as the target while the window runs', () => {
    expect(decide(CASTER, NOW + WINDOW, NOW, holder())).toEqual({
      kind: 'force',
      characterId: CASTER,
    });
  });

  it('keeps the window through a transient ineligibility', () => {
    // Every way a live character can be momentarily unusable: beyond the
    // reach the enemy fights at, in another zone, dead, or not read at all.
    // None of them may spend the window — a taunt would otherwise be worth
    // whatever the caster was doing at the instant it landed.
    const unavailable: (ReturnType<typeof holder> | null)[] = [
      holder({ posX: TUNING.deaggroRangePx + 1 }),
      holder({ zoneId: 2 }),
      holder({ alive: false }),
      null,
    ];
    for (const who of unavailable)
      expect(decide(CASTER, NOW + WINDOW, NOW, who)).toEqual({ kind: 'keep' });
  });

  it('offers the forced target exactly when the challenger list offers it', () => {
    // The gate is not a second opinion about reach: it has to agree with
    // `eligibleThreatChallengers` character by character, or a taunt could
    // force an enemy onto somebody that same tick's re-target decision would
    // refuse to consider — the blind write the original rationale for
    // writing threat only turned down.
    const positions = [
      holder(),
      holder({ posX: TUNING.deaggroRangePx }),
      holder({ posX: TUNING.deaggroRangePx + 1 }),
      holder({ zoneId: 2 }),
      holder({ alive: false }),
    ];
    for (const who of positions) {
      const challenger: ThreatChallenger = {
        characterId: CASTER,
        threat: 1,
        damageThreat: 1,
        ...who,
      };
      const offered =
        eligibleThreatChallengers([challenger], ENEMY, TUNING).length === 1;
      expect(
        decide(CASTER, NOW + WINDOW, NOW, who).kind === 'force',
        `pos=${who.posX} zone=${who.zoneId} alive=${who.alive}`,
      ).toBe(offered);
    }
  });
});

describe('distSq / moveToward (pure geometry helpers, no dedicated spec)', () => {
  it('distSq computes squared euclidean distance', () => {
    expect(distSq(0, 0, 3, 4)).toBe(25);
  });

  it('moveToward snaps to the target when closer than maxStep', () => {
    expect(moveToward(0, 0, 1, 0, 10)).toEqual({ x: 1, y: 0 });
  });

  it('moveToward steps exactly maxStep px toward a distant target', () => {
    const { x, y } = moveToward(0, 0, 100, 0, 10);
    expect(x).toBeCloseTo(10);
    expect(y).toBeCloseTo(0);
  });
});

verifies(
  ConTraceables.CON_003_CHASE_SPEED_IS_ALWAYS_SLOWER_THAN_PLAYER_MOVE_SPEED,
  () => {
    describe('the configured chase speed stays below the player base move speed', () => {
      it('chaseSpeedPxPerSec is strictly less than the player base move speed (180px/s, see docs/BALANCE.md)', () => {
        // No shared exported constant for the player's base move speed exists across
        // the client/server boundary (docs/BALANCE.md documents it as 180px/s) — this
        // hardcodes that documented value as a regression guard, per this spec's own
        // "no automated cross-file test exists today" verification note.
        //
        // The speed is an operator dial in content/config.json now, so
        // this guards the value this repository ships; a modified deployment can
        // still break the invariant; docs/ARCHITECTURE.md records that gap.
        const PLAYER_BASE_MOVE_SPEED_PX_S = 180;
        expect(TUNING.chaseSpeedPxPerSec).toBeLessThan(
          PLAYER_BASE_MOVE_SPEED_PX_S,
        );
      });
    });
  },
);
