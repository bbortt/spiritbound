// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, it, expect } from 'vitest';
import { validateConfig, parseConfig } from './validateConfig';
import { loadConfig } from './configLoader';
import { loadEquipment } from './validateEquipment';
import { XP_CONFIG } from '../client/src/xpReward';
import { BARE_HANDED_RANGE } from '../client/src/weaponGeometry';
import { BAG_COLUMNS, INVENTORY_CONFIG } from '../client/src/bagRows';
import {
  verifies,
  ArchTraceables,
  ConTraceables,
  SwTraceables,
} from '../src/clew/traceables/clew';

const config = loadConfig();

/** The shipped config as plain data, ready to mutate into a violation. */
function mutable(): any {
  return JSON.parse(JSON.stringify(config));
}

const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;

function sumWeights(weights: Record<string, number>): number {
  return RARITIES.reduce((total, rarity) => total + weights[rarity], 0);
}

describe('server config — the shipped file', () => {
  it('passes schema validation', () => {
    expect(validateConfig(config)).toEqual({ valid: true, errors: [] });
  });

  it('has rarity weights summing to 1.0 for both categories', () => {
    expect(sumWeights(config.dropRates.cards.rarityWeights)).toBeCloseTo(1, 10);
    expect(sumWeights(config.dropRates.gear.rarityWeights)).toBeCloseTo(1, 10);
  });

  it('keeps the shipped XP band ordered', () => {
    expect(config.xp.levelDiffPenalty.fullXpWithinLevels).toBeLessThan(
      config.xp.levelDiffPenalty.zeroXpBeyondLevels,
    );
  });

  it('ships regen dials, and allows a zero out-of-combat delay', () => {
    expect(config.regen.tickSeconds).toBeGreaterThan(0);
    expect(config.regen.outOfCombatSeconds).toBeGreaterThanOrEqual(0);

    // Zero is a legitimate tuning position ("recover as soon as damage
    // stops"), so it must validate; a negative delay must not.
    const zeroDelay = mutable();
    zeroDelay.regen.outOfCombatSeconds = 0;
    expect(validateConfig(zeroDelay).valid).toBe(true);

    const negativeDelay = mutable();
    negativeDelay.regen.outOfCombatSeconds = -1;
    expect(validateConfig(negativeDelay).valid).toBe(false);
  });
});

/**
 * Trash mobs never drop legendaries — those are reserved for bosses and the
 * dungeon tiers (BALANCE.md). Moving the weights into an operator-editable file
 * put out of the schema's reach, so this test is what holds the
 * invariant for the values this repository actually ships.
 */
verifies(ConTraceables.CON_004_LEGENDARY_DROP_WEIGHT_IS_ZERO, () => {
  describe('CON-004 — legendary weight in the shipped config', () => {
    it('is zero for both drop categories', () => {
      expect(config.dropRates.cards.rarityWeights.legendary).toBe(0);
      expect(config.dropRates.gear.rarityWeights.legendary).toBe(0);
    });
  });
});

/**
 * The enemy picks the distance the fight is fought at and the player picks the
 * weapon, so these two numbers decide between them whether a basic attack
 * functions at all — and neither file can see the other. The dagger is the
 * short end: at a 220px stopping distance it could not reach the enemy standing
 * still in front of it, which is the regression this asserts away.
 */
verifies(
  ConTraceables.CON_042_AN_ENEMY_STOPS_INSIDE_THE_REACH_OF_THE_SHORTEST_WEAPON,
  () => {
    describe('CON-042 — enemy stopping distance against weapon reach', () => {
      it('leaves every shipped main-hand weapon able to reach a stopped enemy', () => {
        const reaches = loadEquipment()
          .filter((i) => i.slot === 'main_hand')
          .map((i) => i.geometryRange!);

        expect(reaches.length).toBeGreaterThan(0);
        expect(Math.min(...reaches)).toBeGreaterThanOrEqual(
          config.enemies.attackRangePx,
        );
      });

      it('leaves a bare-handed character able to reach one too', () => {
        expect(BARE_HANDED_RANGE).toBeGreaterThanOrEqual(
          config.enemies.attackRangePx,
        );
      });
    });
  },
);

/**
 * The companion bound at the other end of the same approach distance: the cast
 * has to cover more ground than the enemy walked, or stepping one pixel out of
 * the telegraph dodges it while staying in your own reach.
 */
verifies(
  ConTraceables.CON_043_A_CAST_REACHES_FURTHER_THAN_THE_ENEMY_WALKED_TO_FIRE_IT,
  () => {
    describe('CON-043 — cast radius against approach distance', () => {
      it('ships a ratio above one, so the circle is wider than the stop', () => {
        expect(config.enemies.castRadiusRatio).toBeGreaterThan(1);
      });

      it('refuses a ratio of exactly one, where the two coincide', () => {
        const coincides = mutable();
        coincides.enemies.castRadiusRatio = 1.0;
        expect(validateConfig(coincides).valid).toBe(false);
      });

      // The schema's bound is on the ratio, but what reaches the enemy row is a
      // whole number of pixels: rounding to nearest would put a ratio the schema
      // accepts straight back onto the stopping distance it exists to clear.
      it('still clears the stop after the derived radius is made whole', () => {
        const derive = (ratio: number) =>
          Math.ceil(config.enemies.attackRangePx * ratio);
        expect(derive(config.enemies.castRadiusRatio)).toBeGreaterThan(
          config.enemies.attackRangePx,
        );
        expect(derive(1.001)).toBeGreaterThan(config.enemies.attackRangePx);
      });
    });
  },
);

/**
 * The schema allows up to 3.0; the shipped value stays at 1.5 so fighting up is
 * worthwhile without making a suicidal over-pull the fastest progression in a
 * permadeath game.
 */
verifies(
  ConTraceables.CON_018_THE_ABOVE_LEVEL_XP_BONUS_IS_CAPPED_SO_OVER_PULLING_NEVER_PAYS,
  () => {
    describe('CON-018 — the shipped above-level bonus cap', () => {
      it('is at most 1.5 and never below 1.0', () => {
        expect(
          config.xp.levelDiffPenalty.higherLevelBonusCap,
        ).toBeLessThanOrEqual(1.5);
        expect(
          config.xp.levelDiffPenalty.higherLevelBonusCap,
        ).toBeGreaterThanOrEqual(1);
      });
    });
  },
);

verifies(
  SwTraceables.SW_031_RARITY_WEIGHTS_MUST_SUM_TO_ONE_AND_THE_ERROR_NAMES_THE_ACTUAL_SUM,
  () => {
    describe('SW-031 — rarity weight sum', () => {
      it('rejects a table summing to 0.9 and names the actual sum', () => {
        const broken = mutable();
        broken.dropRates.cards.rarityWeights = {
          common: 0.6,
          uncommon: 0.25,
          rare: 0.02,
          epic: 0.03,
          legendary: 0,
        };

        const { valid, errors } = validateConfig(broken);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(/must sum to 1\.0 \(got 0\.9\d*\)/);
      });

      it('rejects a table summing to more than one', () => {
        const broken = mutable();
        broken.dropRates.gear.rarityWeights.epic = 0.3;
        const { valid, errors } = validateConfig(broken);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(/must sum to 1\.0 \(got 1\.2\d*\)/);
      });

      it('rejects an individual weight outside 0.0–1.0', () => {
        const tooBig = mutable();
        tooBig.dropRates.gear.rarityWeights.common = 1.5;
        expect(validateConfig(tooBig).valid).toBe(false);

        const negative = mutable();
        negative.dropRates.cards.baseChance = -0.1;
        expect(validateConfig(negative).valid).toBe(false);
      });
    });
  },
);

verifies(
  SwTraceables.SW_032_THE_XP_LEVEL_BAND_MUST_BE_ORDERED_AND_THE_BONUS_CAP_BOUNDED,
  () => {
    describe('SW-032 — XP band and bonus cap bounds', () => {
      it('rejects a band whose edges are equal or inverted', () => {
        const equal = mutable();
        equal.xp.levelDiffPenalty.fullXpWithinLevels = 8;
        equal.xp.levelDiffPenalty.zeroXpBeyondLevels = 8;
        const { valid, errors } = validateConfig(equal);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(
          /must be less than zeroXpBeyondLevels/,
        );

        const inverted = mutable();
        inverted.xp.levelDiffPenalty.fullXpWithinLevels = 9;
        expect(validateConfig(inverted).valid).toBe(false);
      });

      it('rejects a bonus cap outside 1.0–3.0', () => {
        const tooGenerous = mutable();
        tooGenerous.xp.levelDiffPenalty.higherLevelBonusCap = 3.5;
        expect(validateConfig(tooGenerous).valid).toBe(false);

        const belowOne = mutable();
        belowOne.xp.levelDiffPenalty.higherLevelBonusCap = 0.9;
        expect(validateConfig(belowOne).valid).toBe(false);
      });

      const NON_POSITIVE: Array<[string, (c: any) => void]> = [
        ['drops.despawnSeconds', (c) => (c.drops.despawnSeconds = 0)],
        ['drops.pickupRangePx', (c) => (c.drops.pickupRangePx = 0)],
        ['enemies.respawnSeconds', (c) => (c.enemies.respawnSeconds = -1)],
        ['enemies.aggroRangePx', (c) => (c.enemies.aggroRangePx = 0)],
        ['enemies.attackRangePx', (c) => (c.enemies.attackRangePx = -5)],
        [
          'enemies.basicAttackSeconds',
          (c) => (c.enemies.basicAttackSeconds = 0),
        ],
        ['enemies.deaggroRangePx', (c) => (c.enemies.deaggroRangePx = 0)],
        [
          'enemies.chaseSpeedPxPerSec',
          (c) => (c.enemies.chaseSpeedPxPerSec = 0),
        ],
        [
          'enemies.resetSpeedPxPerSec',
          (c) => (c.enemies.resetSpeedPxPerSec = -80),
        ],
        ['enemies.baseHp', (c) => (c.enemies.baseHp = 0)],
        ['enemies.baseDamage', (c) => (c.enemies.baseDamage = -4)],
        ['xp.baseMonsterXp', (c) => (c.xp.baseMonsterXp = 0)],
        ['regen.tickSeconds', (c) => (c.regen.tickSeconds = 0)],
      ];

      for (const [label, breakIt] of NON_POSITIVE) {
        it(`rejects a non-positive ${label}`, () => {
          const broken = mutable();
          breakIt(broken);
          expect(validateConfig(broken).valid).toBe(false);
        });
      }

      it('holds regen.tickSeconds at a millisecond floor, not just positive', () => {
        // Sub-millisecond is positive but rounds towards a zero-microsecond
        // schedule interval, which is the hang the floor exists to prevent.
        const tooFine = mutable();
        tooFine.regen.tickSeconds = 0.0009;
        expect(validateConfig(tooFine).valid).toBe(false);

        const atFloor = mutable();
        atFloor.regen.tickSeconds = 0.001;
        expect(validateConfig(atFloor).valid).toBe(true);
      });
    });
  },
);

/**
 * Every weapon declares its own pair, so this covers the one case with nothing
 * to read from. At 1.0 an unarmed caster would scale spells better than every
 * traditional weapon and empty hands would be the best main-hand a caster could
 * have, which is why the bound is strict. Zero is legitimate: a server where
 * bare hands cast nothing is an operator's call.
 */
verifies(
  ConTraceables.CON_045_A_WEAPONS_OFF_SCHOOL_AFFINITY_STAYS_UNDER_ITS_ON_SCHOOL_ONE,
  () => {
    describe('CON-045 — the shipped bare-handed magic affinity', () => {
      it('sits at or above zero and strictly below one', () => {
        expect(config.combat.bareHandedMagicAffinity).toBeGreaterThanOrEqual(0);
        expect(config.combat.bareHandedMagicAffinity).toBeLessThan(1);
      });

      it('refuses one, and anything above it', () => {
        for (const value of [1, 1.0001, 2]) {
          const abolished = mutable();
          abolished.combat.bareHandedMagicAffinity = value;
          expect(validateConfig(abolished).valid).toBe(false);
        }
      });

      it('refuses a negative share', () => {
        const negative = mutable();
        negative.combat.bareHandedMagicAffinity = -0.1;
        expect(validateConfig(negative).valid).toBe(false);
      });

      it('allows zero, a server where bare hands cast nothing', () => {
        const silent = mutable();
        silent.combat.bareHandedMagicAffinity = 0;
        expect(validateConfig(silent).valid).toBe(true);
      });
    });
  },
);

verifies(
  ConTraceables.CON_016_AN_INVALID_CONFIG_REFUSES_TO_START_THE_MODULE,
  () => {
    describe('CON-016 — fail-loud parsing', () => {
      it('throws rather than falling back to defaults', () => {
        const broken = mutable();
        broken.dropRates.cards.rarityWeights.epic = 0.5;
        expect(() => parseConfig(broken)).toThrow(/Server config invalid/);
      });

      it('throws on a document missing whole sections', () => {
        expect(() => parseConfig({})).toThrow(/Server config invalid/);
      });
    });
  },
);

/**
 * The other half of 's duplication: the client copies the `xp` block of
 * this file into client/src/xpReward.ts. A retuned config nobody mirrored there
 * would silently make the floating "+N XP" disagree with the XP actually
 * granted. The assertion lives here rather than beside the client copy because
 * the client's tsconfig cannot see the node:fs loader.
 */
verifies(
  ArchTraceables.ARCH_011_THE_CLIENT_DUPLICATES_COMPUTE_XP_REWARD_TO_RENDER_THE_FLOATING_NUMBER,
  () => {
    describe('ARCH-011 — the client XP config duplicate', () => {
      it('matches the shipped content/config.json xp block', () => {
        expect(XP_CONFIG.baseMonsterXp).toBe(config.xp.baseMonsterXp);
        expect(XP_CONFIG.levelDiff).toEqual(config.xp.levelDiffPenalty);
      });
    });
  },
);

/**
 * The same duplication at the same boundary, for the same reason: the inventory
 * panel prices its expand button from a copy of this block, so a retune nobody
 * mirrored would have the button quote one price and the reducer charge
 * another. `BAG_COLUMNS` is checked here too — one purchased row has to be one
 * rendered row, and the grid's width is the client's to choose.
 */
verifies(
  SwTraceables.SW_068_A_BAG_ROW_COSTS_MARKS_AND_THE_PRICE_CLIMBS_WITH_EACH_ROW_BOUGHT,
  () => {
    describe('SW-068 — the client inventory config duplicate', () => {
      it('matches the shipped content/config.json inventory block', () => {
        expect(INVENTORY_CONFIG).toEqual(config.inventory);
      });

      it('lays the grid out as wide as a purchased row', () => {
        expect(BAG_COLUMNS).toBe(config.inventory.slotsPerRow);
      });
    });
  },
);

/**
 * A ceiling below the opening size is a typo, not a tuning choice: the bag
 * would be created above its own maximum and `decideExpand` would refuse every
 * purchase from the first kill onward.
 */
verifies(
  SwTraceables.SW_068_A_BAG_ROW_COSTS_MARKS_AND_THE_PRICE_CLIMBS_WITH_EACH_ROW_BOUGHT,
  () => {
    describe('SW-068 — the shipped inventory bounds', () => {
      it('opens below its own ceiling', () => {
        expect(config.inventory.maxRows).toBeGreaterThanOrEqual(
          config.inventory.startRows,
        );
      });

      it('refuses a ceiling below the opening size', () => {
        const inverted = mutable();
        inverted.inventory.maxRows = config.inventory.startRows - 1;
        expect(validateConfig(inverted).valid).toBe(false);
      });

      it('refuses a fractional row or slot count', () => {
        for (const key of ['startRows', 'slotsPerRow', 'maxRows'] as const) {
          const fractional = mutable();
          fractional.inventory[key] = 2.5;
          expect(validateConfig(fractional).valid).toBe(false);
        }
      });

      // Free rows are an operator's call to make; a negative price is not, and
      // would be a BigInt conversion that pays the player to expand.
      it('allows a free row but not a negative price', () => {
        const free = mutable();
        free.inventory.rowCostMarks = 0;
        expect(validateConfig(free).valid).toBe(true);

        const paid = mutable();
        paid.inventory.rowCostMarks = -5;
        expect(validateConfig(paid).valid).toBe(false);
      });
    });
  },
);

/**
 * The multiplier table is what makes a rare or epic spawn a materially harder
 * fight rather than a recoloured common one. Both bounds matter: below 1.0 a
 * higher rarity would be *weaker* than common, and a flat step would make two
 * rarities indistinguishable in play. Only the schema holds this — the values
 * live in an operator-editable file, out of the compiler's reach.
 */
verifies(
  ConTraceables.CON_026_RARITY_MULTIPLIERS_COVER_EVERY_RARITY_AT_OR_ABOVE_ONE_INCREASING_BY_TIER,
  () => {
    describe('CON-026 — enemy rarity multipliers', () => {
      it('ships an at-or-above-1.0, strictly increasing table for all five rarities', () => {
        const multipliers = config.enemies.rarityMultipliers;
        expect(Object.keys(multipliers).sort()).toEqual([...RARITIES].sort());
        expect(multipliers.common).toEqual({ hp: 1, damage: 1 });

        for (const axis of ['hp', 'damage'] as const) {
          for (let i = 0; i < RARITIES.length; i++) {
            expect(multipliers[RARITIES[i]][axis]).toBeGreaterThanOrEqual(1);
            if (i > 0) {
              expect(multipliers[RARITIES[i]][axis]).toBeGreaterThan(
                multipliers[RARITIES[i - 1]][axis],
              );
            }
          }
        }
      });

      it('rejects a multiplier below 1.0 on either axis', () => {
        const weakHp = mutable();
        weakHp.enemies.rarityMultipliers.common.hp = 0.9;
        expect(validateConfig(weakHp).valid).toBe(false);

        const weakDamage = mutable();
        weakDamage.enemies.rarityMultipliers.common.damage = 0;
        expect(validateConfig(weakDamage).valid).toBe(false);
      });

      it('rejects a tier that does not out-scale the tier below it', () => {
        const equal = mutable();
        equal.enemies.rarityMultipliers.rare.hp =
          equal.enemies.rarityMultipliers.uncommon.hp;
        const { valid, errors } = validateConfig(equal);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(
          /rare\.hp \(2\.5\) must be greater than uncommon\.hp \(2\.5\)/,
        );

        const inverted = mutable();
        inverted.enemies.rarityMultipliers.legendary.damage = 1.1;
        expect(validateConfig(inverted).valid).toBe(false);
      });

      it('rejects a table missing a rarity entirely', () => {
        const incomplete = mutable();
        delete incomplete.enemies.rarityMultipliers.epic;
        expect(validateConfig(incomplete).valid).toBe(false);
      });
    });
  },
);

/**
 * The cast is the enemy's telegraphed attack — it announces itself and gives
 * the player its whole duration to step out of the shape. A ratio below 1.0
 * makes the correct play "ignore the red circle", so the schema is what keeps
 * that unrepresentable rather than merely discouraged; the value itself lives
 * in an operator-editable file, out of the compiler's reach.
 */
verifies(
  ConTraceables.CON_034_A_TELEGRAPHED_CAST_NEVER_HITS_SOFTER_THAN_A_MELEE_SWING,
  () => {
    describe('CON-034 — the cast-to-swing damage ratio', () => {
      it('ships at or above 1.0, preserving the seeded 15-vs-8 differential', () => {
        expect(config.enemies.castDamageRatio).toBeGreaterThanOrEqual(1);
        expect(
          Math.round(
            config.enemies.baseDamage * 2 * config.enemies.castDamageRatio,
          ),
        ).toBe(15);
      });

      it('rejects a ratio below 1.0 and says why', () => {
        const inverted = mutable();
        inverted.enemies.castDamageRatio = 0.9;
        const { valid, errors } = validateConfig(inverted);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(/castDamageRatio must be at least 1/);

        const zeroed = mutable();
        zeroed.enemies.castDamageRatio = 0;
        expect(validateConfig(zeroed).valid).toBe(false);
      });
    });
  },
);

verifies(
  ArchTraceables.ARCH_021_THE_ISSUER_ALLOWLIST_IS_OPERATOR_CONFIG_NOT_A_LITERAL,
  () => {
    describe('the auth block', () => {
      it('ships with login off, because nothing without a login server passes', () => {
        // An enforcing default refuses the integration suite outright: it acts
        // through identities minted by `POST /v1/identity`, whose issuer is
        // the host, and a REST reducer call runs the connection hook just as a
        // WebSocket does — verified against a published module, where a gated
        // reducer call answered `403 issuer is not allowed: localhost`.
        // Enabling it belongs to a deployment with a login server.
        expect(config.auth.requireLogin).toBe(false);
      });

      it('keeps the deployment issuer and audience, so enabling it is one flag', () => {
        // Off with the allowlist already filled in, rather than off and empty:
        // an operator turning login on should not also have to discover what
        // to put here, since a wrong issuer is indistinguishable from an
        // outage.
        expect(config.auth.allowedIssuers.length).toBeGreaterThan(0);
        expect(config.auth.audience.trim()).not.toBe('');
      });

      it('accepts a well-formed enforcing block', () => {
        const raw = mutable();
        raw.auth = {
          requireLogin: true,
          allowedIssuers: ['https://auth.example.test/realms/spiritbound'],
          audience: 'spiritbound-client',
        };
        expect(() => parseConfig(raw)).not.toThrow();
      });

      it('refuses to start when login is on but no issuer is allowed', () => {
        // An empty allowlist refuses every player, which reads as an outage
        // rather than a typo. Better to not start at all.
        const raw = mutable();
        raw.auth = {
          requireLogin: true,
          allowedIssuers: [],
          audience: 'spiritbound-client',
        };
        const result = validateConfig(raw);
        expect(result.valid).toBe(false);
        expect(result.errors.join('\n')).toContain('allowedIssuers');
      });

      it('refuses to start when login is on but the audience is blank', () => {
        const raw = mutable();
        raw.auth = {
          requireLogin: true,
          allowedIssuers: ['https://auth.example.test/realms/spiritbound'],
          audience: '   ',
        };
        expect(validateConfig(raw).valid).toBe(false);
      });

      it('refuses an audience with stray whitespace, which would refuse every player', () => {
        // Blank is already refused; this is the worse case, because it looks
        // correct in the file and is compared verbatim against `aud`.
        const raw = mutable();
        raw.auth = {
          requireLogin: true,
          allowedIssuers: ['https://auth.example.test/realms/spiritbound'],
          audience: 'spiritbound-client ',
        };
        const result = validateConfig(raw);
        expect(result.valid).toBe(false);
        expect(result.errors.join('\n')).toContain('audience');
      });

      it('refuses an issuer with a trailing slash, which would be a different issuer', () => {
        const raw = mutable();
        raw.auth = {
          requireLogin: true,
          allowedIssuers: ['https://auth.example.test/realms/spiritbound/'],
          audience: 'spiritbound-client',
        };
        expect(validateConfig(raw).valid).toBe(false);
      });

      it('refuses a plaintext issuer, since the host fetches its discovery document', () => {
        const raw = mutable();
        raw.auth = {
          requireLogin: true,
          allowedIssuers: ['http://auth.example.test/realms/spiritbound'],
          audience: 'spiritbound-client',
        };
        expect(validateConfig(raw).valid).toBe(false);
      });

      it('allows an empty allowlist while login is off', () => {
        const raw = mutable();
        raw.auth = {
          requireLogin: false,
          allowedIssuers: [],
          audience: 'spiritbound-client',
        };
        expect(() => parseConfig(raw)).not.toThrow();
      });

      it('would still validate with login turned on, so the flag is all it takes', () => {
        // The allowlist is configuration rather than a literal in the rule, so
        // the shipped value is data like any other and has to satisfy the
        // enforcing schema too. Otherwise turning login on trades a working
        // server for a module that refuses to start.
        const raw = mutable();
        raw.auth = { ...config.auth, requireLogin: true };
        expect(validateConfig(raw).valid).toBe(true);
      });
    });
  },
);
