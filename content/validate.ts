// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { z } from 'zod';
import {
  realizes,
  concerns,
  ConTraceables,
  SwTraceables,
  SysTraceables,
} from '../src/clew/traceables/clew';

import { StatModifiersSchema } from './validateEquipment';

export { loadCards } from './loader';

const RARITY = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;
const TYPE = ['active', 'passive'] as const;
const PASSIVE_KIND = ['ward', 'triggered'] as const;
const EFFECT_KIND = ['damage', 'taunt', 'heal'] as const;
const SCHOOL = ['physical', 'magical'] as const;
const SHAPE = ['cone', 'line', 'arc', 'circle'] as const;
const THEME = ['fire', 'earth', 'blade', 'spirit', 'sound'] as const;

export const CardSchema = realizes(
  [
    SwTraceables.SW_074_THE_EFFECTKIND_DISCRIMINATOR_DECIDES_WHAT_A_CAST_DOES_AND_ABSENT_MEANS_DAMAGE,
    SwTraceables.SW_086_AN_ACTIVE_CARD_DECLARES_ONE_OF_FIVE_EFFECT_THEMES_AND_A_PASSIVE_DECLARES_NONE,
  ],
  z
    .object({
      slug: z
        .string()
        .regex(/^[a-z0-9-]+$/, 'must be lowercase-hyphenated (a-z, 0-9, -)'),
      name: z.string().min(1),
      rarity: z.enum(RARITY),
      type: z.enum(TYPE),
      passiveKind: z.enum(PASSIVE_KIND).optional(),
      // What a ward adds while it is held, in the shape an item declares.
      stats: StatModifiersSchema.optional(),
      effectKind: z.enum(EFFECT_KIND).optional(),
      school: z.enum(SCHOOL),
      shape: z.enum(SHAPE),
      theme: z.enum(THEME).optional(),
      // Non-negative rather than positive because a taunt card carries no damage
      // figure at all; the superRefine rule below keeps every other card exactly
      // as strictly positive as this field used to be on its own, and the two
      // kinds that differ from that each own their power rule in crossCheck.
      basePower: z.number().nonnegative(),
      cooldownSeconds: z.number().min(0),
      mpCost: z.number().int().min(0),
      minLevel: z.number().int().min(1).max(50),
      flavor: z.string().min(1),
    })
    .superRefine((card, ctx) => {
      if (card.type === 'passive' && card.passiveKind === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['passiveKind'],
          message: 'passiveKind is required for passive cards',
        });
      }
      if (card.type === 'active' && card.passiveKind !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['passiveKind'],
          message: 'passiveKind must not be set for active cards',
        });
      }
      if (card.type === 'passive' && card.effectKind !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['effectKind'],
          message: 'effectKind must not be set for passive cards',
        });
      }
      if ((card.type === 'active') !== (card.theme !== undefined)) {
        ctx.addIssue({
          code: 'custom',
          path: ['theme'],
          message:
            card.type === 'active'
              ? 'theme is required for active cards'
              : 'theme must not be set for passive cards',
        });
      }
      // Taunt and heal are exempt so that each kind's own rule in crossCheck
      // below is the one that fires: a heal card with no power has to be
      // reported as a heal that heals nothing, not as a generic missing power.
      if (
        card.effectKind !== 'taunt' &&
        card.effectKind !== 'heal' &&
        card.basePower <= 0
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['basePower'],
          message:
            'basePower must be greater than 0 unless effectKind is taunt',
        });
      }
    }),
);

export type CardDef = z.infer<typeof CardSchema>;

const crossCheck = realizes(
  [
    ConTraceables.CON_014_LEGENDARY_CARDS_NEED_MINLEVEL_THIRTY_FIVE_EPIC_CARDS_NEED_TWENTY,
    ConTraceables.CON_015_A_WARD_PASSIVE_CARD_MUST_HAVE_ZERO_MP_COST,
    ConTraceables.CON_049_A_TAUNT_DEALS_NO_DAMAGE_TO_THE_ENEMY_IT_PROVOKES,
    ConTraceables.CON_053_EVERY_WARD_DECLARES_A_STAT_AND_NO_OTHER_CARD_DOES,
    SwTraceables.SW_095_A_HEAL_CAST_LANDS_ON_CHARACTERS_CLAMPS_TO_MISSING_HP_AND_STAMPS_NO_COMBAT_CLOCK,
  ] as const,
  function crossCheck(cards: CardDef[]): string[] {
    const errors: string[] = [];

    const slugs = cards.map((c) => c.slug);
    const dupes = slugs.filter((s, i) => slugs.indexOf(s) !== i);
    if (dupes.length > 0) {
      errors.push(`Duplicate slugs: ${[...new Set(dupes)].join(', ')}`);
    }

    for (const card of cards) {
      if (card.rarity === 'legendary' && card.minLevel < 35) {
        errors.push(
          `${card.slug}: legendary card must have minLevel >= 35 (got ${card.minLevel})`,
        );
      }
      if (card.rarity === 'epic' && card.minLevel < 20) {
        errors.push(
          `${card.slug}: epic card must have minLevel >= 20 (got ${card.minLevel})`,
        );
      }
      if (
        card.type === 'passive' &&
        card.passiveKind === 'ward' &&
        card.mpCost !== 0
      ) {
        errors.push(
          `${card.slug}: ward passive must have mpCost === 0 (got ${card.mpCost})`,
        );
      }
      if (card.passiveKind === 'ward') {
        if (!Object.values(card.stats ?? {}).some((value) => value !== 0)) {
          errors.push(`${card.slug}: ward must declare a non-zero stat`);
        }
      } else if (card.stats !== undefined) {
        errors.push(`${card.slug}: only a ward may declare stats`);
      }
      if (card.effectKind === 'taunt' && card.basePower !== 0) {
        errors.push(
          `${card.slug}: taunt card must have basePower === 0 (got ${card.basePower})`,
        );
      }
      if (card.effectKind === 'heal' && !(card.basePower > 0)) {
        errors.push(
          `${card.slug}: heal card must have basePower > 0 (got ${card.basePower})`,
        );
      }
    }

    return errors;
  },
);

export const validateCards = concerns(
  SysTraceables.SYS_008_CONTENT_IS_AUTHORED_AS_JSON_VALIDATED_THEN_IDEMPOTENTLY_SEEDED,
  function validateCards(cards: unknown[]): {
    valid: boolean;
    errors: string[];
  } {
    const errors: string[] = [];
    const valid: CardDef[] = [];

    for (const item of cards) {
      const result = CardSchema.safeParse(item);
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

export function parseCards(raw: unknown[]): CardDef[] {
  const { valid, errors } = validateCards(raw);
  if (!valid) throw new Error(`Card data invalid:\n${errors.join('\n')}`);
  return raw.map((item) => CardSchema.parse(item));
}
