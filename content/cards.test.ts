// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, it, expect } from 'vitest';
import { validateCards, type CardDef } from './validate';
import { loadCards } from './loader';
import {
  verifies,
  ConTraceables,
  SwTraceables,
} from '../src/clew/traceables/clew';

const cards = loadCards();

/** A minimal, schema-valid active card, ready to mutate into a violation. */
function validActiveCard(overrides: Partial<CardDef> = {}): CardDef {
  return {
    slug: 'test-card',
    name: 'Test Card',
    rarity: 'common',
    type: 'active',
    school: 'physical',
    shape: 'cone',
    theme: 'blade',
    basePower: 10,
    cooldownSeconds: 1,
    mpCost: 5,
    minLevel: 1,
    flavor: 'A test card.',
    ...overrides,
  };
}

/** A minimal, schema-valid ward passive card, ready to mutate into a violation. */
function validWardCard(overrides: Partial<CardDef> = {}): CardDef {
  return {
    slug: 'test-ward',
    name: 'Test Ward',
    rarity: 'common',
    type: 'passive',
    passiveKind: 'ward',
    stats: { physicalDef: 1 },
    school: 'physical',
    shape: 'cone',
    basePower: 10,
    cooldownSeconds: 0,
    mpCost: 0,
    minLevel: 1,
    flavor: 'A test ward.',
    ...overrides,
  };
}

/** A minimal, schema-valid taunt card, ready to mutate into a violation. */
function validTauntCard(overrides: Partial<CardDef> = {}): CardDef {
  return {
    ...validActiveCard({
      effectKind: 'taunt',
      basePower: 0,
      cooldownSeconds: 6,
    }),
    ...overrides,
  };
}

/** A minimal, schema-valid heal card, ready to mutate into a violation. */
function validHealCard(overrides: Partial<CardDef> = {}): CardDef {
  return {
    ...validActiveCard({
      effectKind: 'heal',
      basePower: 12,
      cooldownSeconds: 2,
      school: 'magical',
      shape: 'circle',
      theme: 'spirit',
    }),
    ...overrides,
  };
}

describe('card definitions — schema', () => {
  it('all cards pass Zod schema validation', () => {
    const { valid, errors } = validateCards(cards);
    expect(valid, `Validation errors:\n${errors.join('\n')}`).toBe(true);
  });

  it('no duplicate slugs', () => {
    const slugs = cards.map((c) => c.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('passive cards always have passiveKind defined', () => {
    for (const card of cards.filter((c) => c.type === 'passive')) {
      expect(
        card.passiveKind,
        `${card.slug}: passive card missing passiveKind`,
      ).toBeDefined();
    }
  });

  it('active cards never have passiveKind defined', () => {
    for (const card of cards.filter((c) => c.type === 'active')) {
      expect(
        card.passiveKind,
        `${card.slug}: active card must not have passiveKind`,
      ).toBeUndefined();
    }
  });
});

describe('card definitions — balance rules', () => {
  it('every card that deals damage has basePower > 0', () => {
    for (const card of cards.filter((c) => c.effectKind !== 'taunt')) {
      expect(
        card.basePower,
        `${card.slug}: basePower must be > 0`,
      ).toBeGreaterThan(0);
    }
  });

  it('the shipped taunt card carries no power at all', () => {
    const taunts = cards.filter((c) => c.effectKind === 'taunt');
    expect(taunts.length, 'the shipped set includes a taunt').toBeGreaterThan(
      0,
    );
    for (const card of taunts) {
      expect(
        card.basePower,
        `${card.slug}: taunt must have basePower === 0`,
      ).toBe(0);
    }
  });

  it('the shipped heal card carries power', () => {
    const heals = cards.filter((c) => c.effectKind === 'heal');
    expect(heals.length, 'the shipped set includes a heal').toBeGreaterThan(0);
    for (const card of heals) {
      expect(
        card.basePower,
        `${card.slug}: heal must have basePower > 0`,
      ).toBeGreaterThan(0);
    }
  });

  it('passive cards never declare effectKind', () => {
    for (const card of cards.filter((c) => c.type === 'passive')) {
      expect(
        card.effectKind,
        `${card.slug}: passive card must not declare effectKind`,
      ).toBeUndefined();
    }
  });

  it('legendary cards have minLevel >= 35', () => {
    for (const card of cards.filter((c) => c.rarity === 'legendary')) {
      expect(
        card.minLevel,
        `${card.slug}: legendary must have minLevel >= 35`,
      ).toBeGreaterThanOrEqual(35);
    }
  });

  it('epic cards have minLevel >= 20', () => {
    for (const card of cards.filter((c) => c.rarity === 'epic')) {
      expect(
        card.minLevel,
        `${card.slug}: epic must have minLevel >= 20`,
      ).toBeGreaterThanOrEqual(20);
    }
  });

  it('mpCost for ward passives is always 0', () => {
    for (const card of cards.filter(
      (c) => c.type === 'passive' && c.passiveKind === 'ward',
    )) {
      expect(
        card.mpCost,
        `${card.slug}: ward passive must have mpCost === 0`,
      ).toBe(0);
    }
  });

  it('cooldownSeconds for actives is > 0', () => {
    for (const card of cards.filter((c) => c.type === 'active')) {
      expect(
        card.cooldownSeconds,
        `${card.slug}: active card must have cooldown > 0`,
      ).toBeGreaterThan(0);
    }
  });
});

describe('card definitions — lore rules', () => {
  it('every card has a non-empty flavor string', () => {
    for (const card of cards) {
      expect(card.flavor, `${card.slug}: missing flavor text`).toBeTruthy();
    }
  });
});

// Rejection-path coverage: the balance-rule tests above only prove the
// *shipped* content complies; these prove the validator actually REJECTS a
// synthetic violation of each rule, not just that no violation happens to exist yet.

verifies(
  ConTraceables.CON_014_LEGENDARY_CARDS_NEED_MINLEVEL_THIRTY_FIVE_EPIC_CARDS_NEED_TWENTY,
  () => {
    describe('CON-014 rejection path', () => {
      it('rejects a legendary card with minLevel just under 35', () => {
        const { valid, errors } = validateCards([
          validActiveCard({ rarity: 'legendary', minLevel: 34 }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(
          /legendary card must have minLevel >= 35/,
        );
      });

      it('accepts a legendary card at exactly minLevel 35', () => {
        const { valid } = validateCards([
          validActiveCard({ rarity: 'legendary', minLevel: 35 }),
        ]);
        expect(valid).toBe(true);
      });

      it('rejects an epic card with minLevel just under 20', () => {
        const { valid, errors } = validateCards([
          validActiveCard({ rarity: 'epic', minLevel: 19 }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(/epic card must have minLevel >= 20/);
      });
    });
  },
);

verifies(
  ConTraceables.CON_015_A_WARD_PASSIVE_CARD_MUST_HAVE_ZERO_MP_COST,
  () => {
    describe('CON-015 rejection path', () => {
      it('rejects a ward passive with a nonzero mpCost', () => {
        const { valid, errors } = validateCards([validWardCard({ mpCost: 1 })]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(
          /ward passive must have mpCost === 0/,
        );
      });

      it('accepts a ward passive with mpCost === 0', () => {
        const { valid } = validateCards([validWardCard({ mpCost: 0 })]);
        expect(valid).toBe(true);
      });
    });
  },
);

verifies(
  SwTraceables.SW_074_THE_EFFECTKIND_DISCRIMINATOR_DECIDES_WHAT_A_CAST_DOES_AND_ABSENT_MEANS_DAMAGE,
  () => {
    describe('SW-074 rejection path', () => {
      it('accepts an active card that declares taunt', () => {
        const { valid, errors } = validateCards([validTauntCard()]);
        expect(valid, errors.join('\n')).toBe(true);
      });

      it('accepts an active card that omits effectKind — absent means damage', () => {
        const { valid, errors } = validateCards([validActiveCard()]);
        expect(valid, errors.join('\n')).toBe(true);
      });

      it('accepts an active card that declares heal', () => {
        const { valid, errors } = validateCards([validHealCard()]);
        expect(valid, errors.join('\n')).toBe(true);
      });

      it('rejects an effectKind value outside damage, taunt and heal', () => {
        const forged = {
          ...validActiveCard(),
          effectKind: 'bleed',
        } as unknown;
        const { valid, errors } = validateCards([forged]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(/effectKind/);
      });

      it('rejects a passive card that declares effectKind', () => {
        const { valid, errors } = validateCards([
          validWardCard({ effectKind: 'taunt' }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(
          /effectKind must not be set for passive cards/,
        );
      });

      it('accepts a passive card that leaves effectKind out', () => {
        const { valid, errors } = validateCards([validWardCard()]);
        expect(valid, errors.join('\n')).toBe(true);
      });
    });
  },
);

verifies(
  ConTraceables.CON_049_A_TAUNT_DEALS_NO_DAMAGE_TO_THE_ENEMY_IT_PROVOKES,
  () => {
    describe('CON-049 rejection path', () => {
      it('rejects a taunt card with basePower above zero', () => {
        const { valid, errors } = validateCards([
          validTauntCard({ basePower: 5 }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(
          /taunt card must have basePower === 0/,
        );
      });

      it('accepts a taunt card at basePower zero', () => {
        const { valid, errors } = validateCards([validTauntCard()]);
        expect(valid, errors.join('\n')).toBe(true);
      });

      it('still rejects a damage card at basePower zero', () => {
        const { valid, errors } = validateCards([
          validActiveCard({ basePower: 0 }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(
          /basePower must be greater than 0 unless effectKind is taunt/,
        );
      });
    });
  },
);

verifies(
  SwTraceables.SW_086_AN_ACTIVE_CARD_DECLARES_ONE_OF_FIVE_EFFECT_THEMES_AND_A_PASSIVE_DECLARES_NONE,
  () => {
    describe('card effect theme', () => {
      it.each(['fire', 'earth', 'blade', 'spirit', 'sound'] as const)(
        'accepts an active card themed %s',
        (theme) => {
          const { valid, errors } = validateCards([validActiveCard({ theme })]);
          expect(valid, errors.join('\n')).toBe(true);
        },
      );

      it('rejects an active card without a theme, naming card and field', () => {
        const { errors } = validateCards([
          validActiveCard({ theme: undefined }),
        ]);
        expect(errors).toEqual([
          'test-card: theme: theme is required for active cards',
        ]);
      });

      it('rejects an unknown theme', () => {
        const forged = { ...validActiveCard(), theme: 'ice' } as unknown;
        expect(validateCards([forged]).errors.join('\n')).toMatch(/theme/);
      });

      it('rejects a passive card that declares a theme', () => {
        const { errors } = validateCards([validWardCard({ theme: 'spirit' })]);
        expect(errors).toEqual([
          'test-ward: theme: theme must not be set for passive cards',
        ]);
      });
    });
  },
);

verifies(
  SwTraceables.SW_095_A_HEAL_CAST_LANDS_ON_CHARACTERS_CLAMPS_TO_MISSING_HP_AND_STAMPS_NO_COMBAT_CLOCK,
  () => {
    describe('SW-095 heal card power', () => {
      it('accepts a heal card with positive basePower', () => {
        const { valid, errors } = validateCards([validHealCard()]);
        expect(valid, errors.join('\n')).toBe(true);
      });

      it('rejects a heal card with basePower zero', () => {
        const { valid, errors } = validateCards([
          validHealCard({ basePower: 0 }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(/heal card must have basePower > 0/);
      });

      it('rejects a heal card with negative basePower', () => {
        const { valid, errors } = validateCards([
          validHealCard({ basePower: -5 }),
        ]);
        expect(valid).toBe(false);
        // The schema's own non-negative floor catches this before crossCheck
        // sees the card; crossCheck owns the zero the floor deliberately lets
        // through for a declared effect kind.
        expect(errors.join('\n')).toMatch(/basePower/);
      });

      it('the shipped heal card validates', () => {
        const heals = cards.filter((c) => c.effectKind === 'heal');
        expect(heals, 'the shipped set includes a heal').not.toEqual([]);
        expect(validateCards(heals).errors).toEqual([]);
      });
    });
  },
);

verifies(
  ConTraceables.CON_053_EVERY_WARD_DECLARES_A_STAT_AND_NO_OTHER_CARD_DOES,
  () => {
    describe('ward stats', () => {
      it('every shipped ward passes', () => {
        const wards = cards.filter((c) => c.passiveKind === 'ward');
        expect(wards.length).toBeGreaterThan(0);
        expect(validateCards(wards).errors).toEqual([]);
      });

      it.each([
        ['a ward without stats', validWardCard({ stats: undefined })],
        ['a ward with only zeros', validWardCard({ stats: { maxHp: 0 } })],
        ['an active card', validActiveCard({ stats: { maxHp: 1 } })],
        [
          'a triggered passive',
          validWardCard({ passiveKind: 'triggered', stats: { maxHp: 1 } }),
        ],
      ])('rejects %s', (_name, card) => {
        expect(validateCards([card]).valid).toBe(false);
      });
    });
  },
);
