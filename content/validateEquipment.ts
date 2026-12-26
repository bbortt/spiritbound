// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { z } from 'zod';
import {
  realizes,
  concerns,
  ConTraceables,
  SysTraceables,
} from '../src/clew/traceables/clew';

export { loadEquipment } from './equipmentLoader';

const CATEGORY = ['equipment', 'consumable', 'material', 'quest'] as const;
export const SLOT = [
  'head',
  'chest',
  'hands',
  'legs',
  'boots',
  'main_hand',
  'off_hand',
  'necklace',
  'ring',
  'earring',
] as const;
const RARITY = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;
const ARMOR_WEIGHT = ['cloth', 'chain', 'plate'] as const;
const SCHOOL = ['physical', 'magical'] as const;
const SHAPE = ['cone', 'line', 'arc', 'circle'] as const;

// Additive stat modifiers an item can grant. Mirrors StatBlock (spacetimedb/src/types.ts)
// but every field is optional — a ring might only give +maxHp.
export const StatModifiersSchema = z.object({
  power: z.number().nonnegative().optional(),
  knowledge: z.number().nonnegative().optional(),
  health: z.number().nonnegative().optional(),
  will: z.number().nonnegative().optional(),
  agility: z.number().nonnegative().optional(),
  precision: z.number().nonnegative().optional(),
  maxHp: z.number().nonnegative().optional(),
  hpRegen: z.number().nonnegative().optional(),
  maxMp: z.number().nonnegative().optional(),
  mpRegen: z.number().nonnegative().optional(),
  moveSpeed: z.number().nonnegative().optional(),
  weaponDamage: z.number().nonnegative().optional(),
  physicalAttack: z.number().nonnegative().optional(),
  magicAttack: z.number().nonnegative().optional(),
  attackSpeed: z.number().nonnegative().optional(),
  castingSpeed: z.number().nonnegative().optional(),
  physicalCrit: z.number().nonnegative().optional(),
  magicCrit: z.number().nonnegative().optional(),
  accuracy: z.number().nonnegative().optional(),
  magicAccuracy: z.number().nonnegative().optional(),
  healingBoost: z.number().nonnegative().optional(),
  threatModifier: z.number().min(-0.5).max(0.5).optional(),
  physicalDef: z.number().nonnegative().optional(),
  magicDef: z.number().nonnegative().optional(),
  evasion: z.number().nonnegative().optional(),
  parry: z.number().nonnegative().optional(),
  block: z.number().nonnegative().optional(),
  magicResist: z.number().nonnegative().optional(),
});

export type StatModifiers = z.infer<typeof StatModifiersSchema>;

/**
 * How much of one school's attack stat a weapon carries. A share of a stat the
 * attacker already has, so one is the ceiling; zero is allowed and means the
 * weapon carries none of it.
 *
 * Required of every `main_hand` item, the same way its geometry is. Nothing is
 * inferred from `weaponSchool`: what a weapon scales is readable beside what it
 * hits for, and an item that forgot to say is a validation error rather than a
 * silent default.
 */
const AffinitySchema = realizes(
  ConTraceables.CON_045_A_WEAPONS_OFF_SCHOOL_AFFINITY_STAYS_UNDER_ITS_ON_SCHOOL_ONE,
  z
    .number()
    .min(0, { message: 'an affinity cannot be negative' })
    .max(1, {
      message:
        'an affinity cannot exceed 1.0 — it is the share of an attack stat ' +
        'the weapon passes through, not a multiplier on it',
    })
    .nullable()
    .optional(),
);

export const ItemSchema = realizes(
  ConTraceables.CON_009_MAIN_HAND_ITEMS_REQUIRE_FULL_WEAPON_GEOMETRY_EVERYTHING_ELSE_FORBIDS_IT,
  z
    .object({
      slug: z
        .string()
        .regex(/^[a-z0-9_-]+$/, 'must be lowercase (a-z, 0-9, -, _)'),
      name: z.string().min(1),
      category: z.enum(CATEGORY),
      slot: z.enum(SLOT).nullable(),
      rarity: z.enum(RARITY),
      minLevel: z.number().int().nonnegative(),
      armorWeight: z.enum(ARMOR_WEIGHT).nullable(),
      weaponSchool: z.enum(SCHOOL).nullable(),
      physicalAffinity: AffinitySchema,
      magicAffinity: AffinitySchema,
      geometryShape: z.enum(SHAPE).nullable(),
      geometryWidth: z.number().positive().nullable(),
      geometryRange: z.number().positive().nullable(),
      stats: StatModifiersSchema,
      flavor: z.string().min(1),
    })
    .superRefine((item, ctx) => {
      const isMainHand = item.slot === 'main_hand';

      if (isMainHand) {
        if (item.weaponSchool === null) {
          ctx.addIssue({
            code: 'custom',
            path: ['weaponSchool'],
            message: 'weaponSchool is required for main_hand items',
          });
        }
        if (item.geometryShape === null) {
          ctx.addIssue({
            code: 'custom',
            path: ['geometryShape'],
            message: 'geometryShape is required for main_hand items',
          });
        }
        if (item.geometryWidth === null) {
          ctx.addIssue({
            code: 'custom',
            path: ['geometryWidth'],
            message: 'geometryWidth is required for main_hand items',
          });
        }
        if (item.geometryRange === null) {
          ctx.addIssue({
            code: 'custom',
            path: ['geometryRange'],
            message: 'geometryRange is required for main_hand items',
          });
        }
        for (const field of ['physicalAffinity', 'magicAffinity'] as const) {
          if (item[field] == null) {
            ctx.addIssue({
              code: 'custom',
              path: [field],
              message: `${field} is required for main_hand items`,
            });
          }
        }
        // A weapon that scales its off-school better than the school it claims
        // to be has the wrong weaponSchool, not an interesting design: that
        // field is what names the weapon's stronger side, and a sword passing
        // more magic than physical is a wand with a blade painted on.
        const onSchool =
          item.weaponSchool === 'magical'
            ? item.magicAffinity
            : item.physicalAffinity;
        const offSchool =
          item.weaponSchool === 'magical'
            ? item.physicalAffinity
            : item.magicAffinity;
        if (onSchool != null && offSchool != null && offSchool > onSchool) {
          ctx.addIssue({
            code: 'custom',
            // The offending field is whichever one is the off-school side, so
            // the path follows the weapon's school rather than guessing.
            path: [
              item.weaponSchool === 'magical'
                ? 'physicalAffinity'
                : 'magicAffinity',
            ],
            message:
              `off-school affinity (${offSchool}) exceeds on-school ` +
              `(${onSchool}) — a ${item.weaponSchool} weapon that favours the ` +
              'other school should declare that school instead',
          });
        }
      } else {
        if (item.weaponSchool !== null) {
          ctx.addIssue({
            code: 'custom',
            path: ['weaponSchool'],
            message: 'weaponSchool must be null unless slot is main_hand',
          });
        }
        if (
          item.geometryShape !== null ||
          item.geometryWidth !== null ||
          item.geometryRange !== null
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['geometryShape'],
            message: 'geometry fields must be null unless slot is main_hand',
          });
        }
        // Only the main-hand routes attack stats, so an affinity anywhere else
        // would be read by nothing — and reading as a boot that boosts spells
        // is exactly the kind of quiet lie the schema exists to catch.
        for (const field of ['physicalAffinity', 'magicAffinity'] as const) {
          if (item[field] != null) {
            ctx.addIssue({
              code: 'custom',
              path: [field],
              message: `${field} must be unset unless slot is main_hand`,
            });
          }
        }
      }
    }),
);

export type ItemDef = z.infer<typeof ItemSchema>;

// Cross-item + item-balancer rules that don't fit cleanly into per-field schema shape.
const crossCheck = realizes(
  [
    ConTraceables.CON_010_ARMOR_WEIGHT_IS_FORBIDDEN_ON_MAIN_HAND_AND_OFF_HAND_ITEMS,
    ConTraceables.CON_011_EPIC_ITEMS_NEED_A_STAT_OF_TWENTY_LEGENDARY_ITEMS_NEED_FORTY,
    ConTraceables.CON_012_PER_ITEM_MOVESPEED_AND_EVASION_MODIFIERS_ARE_CAPPED,
    ConTraceables.CON_013_A_WIDE_MAIN_HAND_WEAPON_CAPS_ITS_TOTAL_DAMAGE_STATS_AT_TWENTY,
  ] as const,
  function crossCheck(items: ItemDef[]): string[] {
    const errors: string[] = [];

    const slugs = items.map((i) => i.slug);
    const dupes = slugs.filter((s, i) => slugs.indexOf(s) !== i);
    if (dupes.length > 0) {
      errors.push(`Duplicate slugs: ${[...new Set(dupes)].join(', ')}`);
    }

    for (const item of items) {
      // Weapons and focuses aren't cloth/chain/plate — armor weight only applies to armor slots.
      if (
        item.armorWeight !== null &&
        (item.slot === 'main_hand' || item.slot === 'off_hand')
      ) {
        errors.push(
          `${item.slug}: armorWeight must be null for ${item.slot} items (weapons/focuses aren't cloth/chain/plate)`,
        );
      }

      const statValues = Object.values(item.stats) as number[];
      const maxStat = statValues.length > 0 ? Math.max(...statValues) : 0;

      if (item.rarity === 'epic' && maxStat < 20) {
        errors.push(
          `${item.slug}: epic item must have at least one stat >= 20 (max found: ${maxStat})`,
        );
      }
      if (item.rarity === 'legendary' && maxStat < 40) {
        errors.push(
          `${item.slug}: legendary item must have at least one stat >= 40 (max found: ${maxStat})`,
        );
      }

      if (item.stats.moveSpeed !== undefined && item.stats.moveSpeed >= 0.5) {
        errors.push(
          `${item.slug}: moveSpeed is a multiplier and must be < 0.5 (got ${item.stats.moveSpeed})`,
        );
      }
      if (item.stats.evasion !== undefined && item.stats.evasion >= 0.2) {
        errors.push(
          `${item.slug}: evasion is capped at 0.20 per item (got ${item.stats.evasion})`,
        );
      }

      // Balance rule (item-balancer seam): wide area = lower damage. A main_hand weapon
      // may not have both a wide/forgiving shape (width > 1.0) AND high damage output.
      if (
        item.slot === 'main_hand' &&
        item.geometryWidth !== null &&
        item.geometryWidth > 1.0
      ) {
        const totalDamage =
          (item.stats.weaponDamage ?? 0) +
          (item.stats.physicalAttack ?? 0) +
          (item.stats.magicAttack ?? 0);
        if (totalDamage > 20) {
          errors.push(
            `weapon ${item.slug} has wide geometry (width > 1.0) but high damage — violates ` +
              `the power-vs-area balance rule. Reduce damage or narrow the shape.`,
          );
        }
      }
    }

    return errors;
  },
);

export const validateEquipment = concerns(
  SysTraceables.SYS_008_CONTENT_IS_AUTHORED_AS_JSON_VALIDATED_THEN_IDEMPOTENTLY_SEEDED,
  function validateEquipment(items: unknown[]): {
    valid: boolean;
    errors: string[];
  } {
    const errors: string[] = [];
    const valid: ItemDef[] = [];

    for (const item of items) {
      const result = ItemSchema.safeParse(item);
      if (!result.success) {
        const slug =
          typeof (item as Record<string, unknown>)?.slug === 'string'
            ? ((item as Record<string, unknown>).slug as string)
            : '(unknown)';
        for (const issue of result.error.issues) {
          const path = issue.path.join('.') || 'root';
          errors.push(`${slug}: ${path}: ${issue.message}`);
        }
      } else {
        valid.push(result.data);
      }
    }

    errors.push(...crossCheck(valid));
    return { valid: errors.length === 0, errors };
  },
);

export function parseEquipment(raw: unknown[]): ItemDef[] {
  const { valid, errors } = validateEquipment(raw);
  if (!valid) throw new Error(`Equipment data invalid:\n${errors.join('\n')}`);
  return raw.map((item) => ItemSchema.parse(item));
}
