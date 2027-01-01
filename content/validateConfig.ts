// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { z } from 'zod';
import {
  realizes,
  concerns,
  ArchTraceables,
  ConTraceables,
  SwTraceables,
  SysTraceables,
} from '../src/clew/traceables/clew';

export { loadConfig } from './configLoader';

/**
 * validateConfig.ts — schema for content/config.json, the SERVER-OPERATOR
 * tunable balance file (as opposed to cards.json/equipment.json, which are
 * authored content). See docs/ARCHITECTURE.md.
 *
 * Pure: no node:fs here, so the SpacetimeDB bundle can tree-shake the loader
 * away and import only parseConfig.
 */

const RARITY = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;

/** Floating-point slack for the "weights sum to 1.0" check. */
const SUM_EPSILON = 1e-9;

/**
 * An OIDC issuer: `https://host[:port]/path`, no trailing slash, no whitespace,
 * no query or fragment. Deliberately a regular expression — see the note at
 * `allowedIssuers`.
 */
const ISSUER_URL = /^https:\/\/[^\s/?#:]+(?::\d+)?(?:\/[^\s?#]*[^\s?#/])?$/;

const chance = z.number().min(0).max(1);
const positive = z.number().positive();

const RarityWeightsSchema = z.object({
  common: chance,
  uncommon: chance,
  rare: chance,
  epic: chance,
  legendary: chance,
});

/**
 * Who may connect: this is the operator's half of the connection check.
 *
 * `requireLogin` exists because local development has no login server:
 * `pnpm db:start` with `pnpm ui:start` connects without credentials and
 * SpacetimeDB mints an anonymous identity. A hardcoded issuer would make the
 * game unplayable offline, which is why this lives here at all.
 *
 * It ships off, because nothing without a login server can satisfy the check:
 * the integration suite acts through identities minted by `POST /v1/identity`,
 * whose issuer is the host, and a REST reducer call runs the connection hook
 * just as a WebSocket does. An enforcing default refuses the whole test suite.
 *
 * Turning it on belongs to the deployment, and only once the client can obtain
 * a token from the login server; until then it would lock every player out.
 *
 * Turning it on without an issuer is refused rather than accepted, because
 * that failure is silent and backwards: an empty allowlist rejects every
 * player, which reads as a Keycloak outage rather than a typo, and an invalid
 * config refuses to start the module.
 */
const AuthSchema = realizes(
  ArchTraceables.ARCH_021_THE_ISSUER_ALLOWLIST_IS_OPERATOR_CONFIG_NOT_A_LITERAL,
  z
    .object({
      requireLogin: z.boolean(),
      /**
       * Exact `iss` strings. Compared verbatim, because `Identity` is derived
       * from the exact claim — a trailing slash is a different player, so the
       * schema refuses one rather than quietly normalising it and leaving the
       * operator to wonder why nobody can log in.
       */
      allowedIssuers: z.array(
        z
          .string()
          // Matched by pattern rather than `z.string().url()`, which is not a
          // style choice: zod's URL check calls the `URL` constructor, and
          // SpacetimeDB's module runtime does not provide one. The schema
          // then passes under Node and fails inside the module, where it
          // surfaces as `Invalid URL` at publish time with nothing to say the
          // value was fine. Measured, after publishing exactly that.
          .regex(ISSUER_URL, {
            message:
              'an issuer must be an https URL with no trailing slash, e.g. https://auth.example.com/realms/spiritbound — it is fetched over the network, and `iss` is compared by exact string',
          }),
      ),
      /** The OIDC client id this database's tokens must be issued for. */
      audience: z.string(),
    })
    .superRefine((auth, ctx) => {
      if (!auth.requireLogin) return;
      if (auth.allowedIssuers.length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['allowedIssuers'],
          message:
            'requireLogin is true but no issuer is allowed, so every player would be refused',
        });
      }
      if (auth.audience.trim() === '') {
        ctx.addIssue({
          code: 'custom',
          path: ['audience'],
          message:
            'requireLogin is true but no audience is set, so every token would be refused',
        });
      } else if (auth.audience !== auth.audience.trim()) {
        // Compared verbatim against the token's `aud`, exactly as the issuer
        // is, so a stray space is not cosmetic: it validates, the module
        // starts, and then every player is told the token was issued for
        // another application. Refused rather than trimmed, for the same
        // reason a trailing slash on an issuer is refused.
        ctx.addIssue({
          code: 'custom',
          path: ['audience'],
          message:
            'the audience has leading or trailing whitespace, and is compared verbatim against the token\u2019s `aud`, so every token would be refused',
        });
      }
    }),
);

/**
 * A weight table that does not sum to 1.0 silently biases the rarity roll:
 * pickWeightedRarity walks a cumulative range, so a short table over-returns
 * the fallback tier and a long one makes the top tiers unreachable. The
 * message carries the actual sum because the reader is a server operator
 * staring at five numbers, not the author of this schema.
 */
const DropCategorySchema = realizes(
  SwTraceables.SW_031_RARITY_WEIGHTS_MUST_SUM_TO_ONE_AND_THE_ERROR_NAMES_THE_ACTUAL_SUM,
  z
    .object({
      baseChance: chance,
      rarityWeights: RarityWeightsSchema,
    })
    .superRefine((category, ctx) => {
      const sum = RARITY.reduce(
        (total, rarity) => total + category.rarityWeights[rarity],
        0,
      );
      if (Math.abs(sum - 1) > SUM_EPSILON) {
        ctx.addIssue({
          code: 'custom',
          path: ['rarityWeights'],
          message: `rarity weights must sum to 1.0 (got ${sum})`,
        });
      }
    }),
);

/**
 * The band edges must be ordered — the falloff divides by the distance
 * between them — and the bonus cap is bounded so no config can make suicidal
 * over-pulling the fastest way to level.
 */
const LevelDiffPenaltySchema = concerns(
  ConTraceables.CON_018_THE_ABOVE_LEVEL_XP_BONUS_IS_CAPPED_SO_OVER_PULLING_NEVER_PAYS,
  realizes(
    SwTraceables.SW_032_THE_XP_LEVEL_BAND_MUST_BE_ORDERED_AND_THE_BONUS_CAP_BOUNDED,
    z
      .object({
        fullXpWithinLevels: z.number().int().min(0),
        zeroXpBeyondLevels: z.number().int().min(1),
        higherLevelBonusCap: z.number().min(1).max(3),
      })
      .superRefine((penalty, ctx) => {
        if (penalty.fullXpWithinLevels >= penalty.zeroXpBeyondLevels) {
          ctx.addIssue({
            code: 'custom',
            path: ['fullXpWithinLevels'],
            message:
              `fullXpWithinLevels (${penalty.fullXpWithinLevels}) must be less ` +
              `than zeroXpBeyondLevels (${penalty.zeroXpBeyondLevels})`,
          });
        }
      }),
  ),
);

/**
 * The per-rarity `{hp, damage}` pair an enemy's base stats are multiplied by.
 * Deliberately NOT `RarityWeightsSchema`: that one is five 0..1 chances summing
 * to 1.0, this one is five unbounded-above multipliers with no sum at all.
 */
const RarityMultiplierPairSchema = z.object({
  hp: z.number().min(1),
  damage: z.number().min(1),
});

/**
 * A multiplier below 1.0 would make a higher-rarity enemy weaker than a common
 * one, and a non-increasing step would make two rarities indistinguishable in a
 * fight — both defeat the point of the rarity axis. The message names the two
 * tiers and both values because the reader is a server operator retuning a
 * table, not the author of this schema.
 */
const RarityMultipliersSchema = realizes(
  ConTraceables.CON_026_RARITY_MULTIPLIERS_COVER_EVERY_RARITY_AT_OR_ABOVE_ONE_INCREASING_BY_TIER,
  z
    .object({
      common: RarityMultiplierPairSchema,
      uncommon: RarityMultiplierPairSchema,
      rare: RarityMultiplierPairSchema,
      epic: RarityMultiplierPairSchema,
      legendary: RarityMultiplierPairSchema,
    })
    .superRefine((multipliers, ctx) => {
      for (const axis of ['hp', 'damage'] as const) {
        for (let i = 1; i < RARITY.length; i++) {
          const lower = RARITY[i - 1];
          const higher = RARITY[i];
          if (multipliers[higher][axis] <= multipliers[lower][axis]) {
            ctx.addIssue({
              code: 'custom',
              path: [higher, axis],
              message:
                `${higher}.${axis} (${multipliers[higher][axis]}) must be ` +
                `greater than ${lower}.${axis} (${multipliers[lower][axis]})`,
            });
          }
        }
      }
    }),
);

/**
 * A cast that lands for less than an ordinary swing inverts the telegraph: the
 * red circle on the ground is only worth dodging because standing in it costs
 * more than trading hits. The bound sits on the ratio rather than on a second
 * damage number so it survives any retune of `baseDamage`, and the message
 * names the value because the reader is a server operator, not this schema's
 * author.
 */
const CastDamageRatioSchema = realizes(
  ConTraceables.CON_034_A_TELEGRAPHED_CAST_NEVER_HITS_SOFTER_THAN_A_MELEE_SWING,
  z.number().min(1, {
    message:
      'castDamageRatio must be at least 1.0 — a cast that hits softer than ' +
      'a melee swing makes the telegraph pointless',
  }),
);

/**
 * The telegraph is only a choice if leaving it costs something. At a ratio of
 * 1.0 the circle ends exactly where the enemy stopped, so a character steps one
 * pixel out, stays inside their own weapon's reach, and never takes a cast
 * again. The bound is on the ratio rather than on a second pixel count because
 * the failure this prevents is the two numbers quietly becoming equal.
 */
const CastRadiusRatioSchema = realizes(
  ConTraceables.CON_043_A_CAST_REACHES_FURTHER_THAN_THE_ENEMY_WALKED_TO_FIRE_IT,
  z.number().gt(1, {
    message:
      'castRadiusRatio must be greater than 1.0 — a cast that ends where the ' +
      'enemy stopped is dodged by standing one pixel further out',
  }),
);

/**
 * The bag's size and its price. `rowCostMarks` may be zero — free rows are a
 * legitimate operator choice for a server that does not want the sink — but a
 * ceiling below the starting size is not, so the two are cross-checked rather
 * than bounded individually.
 */
const InventorySchema = z
  .object({
    startRows: z.number().int().min(1),
    slotsPerRow: z.number().int().min(1),
    maxRows: z.number().int().min(1),
    rowCostMarks: z.number().int().min(0),
  })
  .superRefine((inventory, ctx) => {
    if (inventory.maxRows < inventory.startRows) {
      ctx.addIssue({
        code: 'custom',
        path: ['maxRows'],
        message:
          `maxRows (${inventory.maxRows}) is below startRows ` +
          `(${inventory.startRows}) — the bag would open above its own ceiling`,
      });
    }
  });

/**
 * How much of the attacker's magicAttack an empty hand lets through. Every
 * weapon declares its own pair, so this covers the one case with nothing to
 * read from. Strictly below one, because at one an unarmed caster would scale
 * spells better than every traditional weapon and empty hands would be the best
 * main-hand a caster could have. Zero is allowed: a server where bare hands
 * cast nothing is an operator's call to make.
 */
const BareHandedMagicAffinitySchema = realizes(
  ConTraceables.CON_045_A_WEAPONS_OFF_SCHOOL_AFFINITY_STAYS_UNDER_ITS_ON_SCHOOL_ONE,
  z
    .number()
    .min(0, { message: 'bareHandedMagicAffinity cannot be negative' })
    .lt(1, {
      message:
        'bareHandedMagicAffinity must be below 1.0 — at 1.0 an empty hand ' +
        'scales spells better than any weapon that passes a share of them',
    }),
);

export const ConfigSchema = concerns(
  SysTraceables.SYS_009_SERVER_OPERATORS_TUNE_BALANCE_THROUGH_A_VALIDATED_CONFIG_FILE,
  z.object({
    dropRates: z.object({
      cards: DropCategorySchema,
      gear: DropCategorySchema,
    }),
    xp: z.object({
      baseMonsterXp: positive,
      levelDiffPenalty: LevelDiffPenaltySchema,
    }),
    // Marks are written to a u64 column, so a fractional or negative rate
    // would not be a balance choice but a BigInt conversion that throws
    // mid-kill. Zero is allowed and means "kills stop paying", which is an
    // operator's call to make.
    currency: z.object({
      marksPerKill: z.number().int().min(0),
    }),
    combat: z.object({
      bareHandedMagicAffinity: BareHandedMagicAffinitySchema,
    }),
    auth: AuthSchema,
    drops: z.object({
      despawnSeconds: positive,
      pickupRangePx: positive,
    }),
    // Slot counts are written to a u32 column and compared against a row count,
    // so every one of these is a whole number of slots or of marks rather than
    // a balance curve. `maxRows` below `startRows` would make the bag
    // unexpandable from the moment it opens, which is a typo rather than a
    // tuning choice, so the schema refuses it outright.
    inventory: InventorySchema,
    regen: z.object({
      // The cadence is free to change without retuning a rate, because the
      // rates are per second and the tick only decides how coarsely that
      // second is paid out (see docs/BALANCE.md#resource-regeneration). A
      // sub-second tick is a legitimate smoothness choice, so this is not an
      // int — but the floor is a millisecond rather than `positive`, because
      // the module converts this to whole microseconds and anything under
      // 0.0000005 s rounds to an interval of zero, which is the hang the
      // bound exists to prevent. A millisecond rather than that rounding
      // boundary itself: nothing legitimate ticks faster, and this still only
      // rules out the hang — a 1 ms cadence scans every character a thousand
      // times a second, and no schema can tell an operator that is unwise.
      tickSeconds: z.number().min(0.001),
      // Zero is allowed and means "regenerate the moment damage stops", which
      // is a tuning position an operator may want; a negative delay would
      // instead read as combat ending before it started.
      outOfCombatSeconds: z.number().min(0),
    }),
    enemies: z.object({
      respawnSeconds: positive,
      aggroRangePx: positive,
      /** How close a chasing enemy comes before it stops and attacks. */
      attackRangePx: positive,
      /** Multiplied by `attackRangePx` to get the telegraphed cast's radius. */
      castRadiusRatio: CastRadiusRatioSchema,
      /**
       * Seconds between an enemy's single-target swings. Positive rather than
       * bounded against the cast's own timer: a swing slower than the cast is a
       * strange archetype, not an invalid one, and the thing that keeps the
       * swing the smaller hit is the cast-damage ratio rather than anything
       * about the cadence.
       */
      basicAttackSeconds: positive,
      deaggroRangePx: positive,
      chaseSpeedPxPerSec: positive,
      resetSpeedPxPerSec: positive,
      // The zone-1 archetype's base stats, level-1 and common-rarity, before
      // rules/enemyScaling.ts applies level and rarity to them. They are dials
      // here rather than authored content only until a real enemy-definition
      // pipeline exists (content/enemies.json); at that point per-archetype
      // values move there and these two become the fallback.
      baseHp: positive,
      baseDamage: positive,
      castDamageRatio: CastDamageRatioSchema,
      rarityMultipliers: RarityMultipliersSchema,
    }),
  }),
);

export type ServerConfig = z.infer<typeof ConfigSchema>;
export type RarityWeights = ServerConfig['dropRates']['cards']['rarityWeights'];
export type LevelDiffPenalty = ServerConfig['xp']['levelDiffPenalty'];
export type RarityMultipliers = ServerConfig['enemies']['rarityMultipliers'];
export type EnemyConfig = ServerConfig['enemies'];

export function validateConfig(raw: unknown): {
  valid: boolean;
  errors: string[];
} {
  const result = ConfigSchema.safeParse(raw);
  if (result.success) return { valid: true, errors: [] };
  return {
    valid: false,
    errors: result.error.issues.map(
      (issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`,
    ),
  };
}

/**
 * Throw-on-invalid, like parseCards/parseEquipment. There is deliberately no
 * fallback to defaults: a server that boots on an invalid balance file runs an
 * economy on numbers nobody chose.
 */
export const parseConfig = realizes(
  ConTraceables.CON_016_AN_INVALID_CONFIG_REFUSES_TO_START_THE_MODULE,
  function parseConfig(raw: unknown): ServerConfig {
    const { valid, errors } = validateConfig(raw);
    if (!valid) throw new Error(`Server config invalid:\n${errors.join('\n')}`);
    return ConfigSchema.parse(raw);
  },
);
