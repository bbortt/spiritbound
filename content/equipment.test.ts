// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { describe, it, expect } from 'vitest';
import {
  validateEquipment,
  loadEquipment,
  SLOT,
  type ItemDef,
} from './validateEquipment';
import {
  verifies,
  ConTraceables,
  SwTraceables,
} from '../src/clew/traceables/clew';
import {
  computeRaceBase,
  computeEffectiveStats,
} from '../spacetimedb/src/rules/stats';
import { EMPTY_STAT_BLOCK } from '../spacetimedb/src/types';

const items = loadEquipment();

/** A minimal, schema-valid non-weapon item, ready to mutate into a violation. */
function validArmorItem(overrides: Partial<ItemDef> = {}): ItemDef {
  return {
    slug: 'test-item',
    name: 'Test Item',
    category: 'equipment',
    slot: 'chest',
    rarity: 'common',
    minLevel: 1,
    armorWeight: 'cloth',
    weaponSchool: null,
    geometryShape: null,
    geometryWidth: null,
    geometryRange: null,
    stats: { physicalDef: 5 },
    flavor: 'A test item.',
    ...overrides,
  };
}

/** A minimal, schema-valid main_hand weapon, ready to mutate into a violation. */
function validWeaponItem(overrides: Partial<ItemDef> = {}): ItemDef {
  return {
    slug: 'test-weapon',
    name: 'Test Weapon',
    category: 'equipment',
    slot: 'main_hand',
    rarity: 'common',
    minLevel: 1,
    armorWeight: null,
    weaponSchool: 'physical',
    physicalAffinity: 1,
    magicAffinity: 0.15,
    geometryShape: 'cone',
    geometryWidth: 0.4,
    geometryRange: 120,
    stats: { weaponDamage: 8 },
    flavor: 'A test weapon.',
    ...overrides,
  };
}

describe('equipment — schema', () => {
  it('all items pass Zod schema validation', () => {
    const { valid, errors } = validateEquipment(items);
    expect(valid, `Validation errors:\n${errors.join('\n')}`).toBe(true);
  });

  it('no duplicate slugs', () => {
    const slugs = items.map((i) => i.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('main_hand items always have weaponSchool + geometry', () => {
    for (const item of items.filter((i) => i.slot === 'main_hand')) {
      expect(
        item.weaponSchool,
        `${item.slug}: main_hand item missing weaponSchool`,
      ).not.toBeNull();
      expect(
        item.geometryShape,
        `${item.slug}: main_hand item missing geometryShape`,
      ).not.toBeNull();
      expect(
        item.geometryWidth,
        `${item.slug}: main_hand item missing geometryWidth`,
      ).not.toBeNull();
      expect(
        item.geometryRange,
        `${item.slug}: main_hand item missing geometryRange`,
      ).not.toBeNull();
    }
  });

  it('non-weapon slots never have weaponSchool', () => {
    for (const item of items.filter((i) => i.slot !== 'main_hand')) {
      expect(
        item.weaponSchool,
        `${item.slug}: non-weapon item must not have weaponSchool`,
      ).toBeNull();
    }
  });

  it('armorWeight null for weapons and off_hand items', () => {
    for (const item of items.filter(
      (i) => i.slot === 'main_hand' || i.slot === 'off_hand',
    )) {
      expect(
        item.armorWeight,
        `${item.slug}: ${item.slot} item must not have armorWeight`,
      ).toBeNull();
    }
  });
});

describe('equipment — balance rules', () => {
  it('wide weapons (width > 1.0) have total damage stats <= 20', () => {
    for (const item of items.filter(
      (i) => i.slot === 'main_hand' && (i.geometryWidth ?? 0) > 1.0,
    )) {
      const totalDamage =
        (item.stats.weaponDamage ?? 0) +
        (item.stats.physicalAttack ?? 0) +
        (item.stats.magicAttack ?? 0);
      expect(
        totalDamage,
        `${item.slug}: wide weapon has total damage > 20 (power-vs-area violation)`,
      ).toBeLessThanOrEqual(20);
    }
  });

  it('no item has evasion >= 0.20', () => {
    for (const item of items) {
      if (item.stats.evasion !== undefined) {
        expect(
          item.stats.evasion,
          `${item.slug}: evasion must be < 0.20`,
        ).toBeLessThan(0.2);
      }
    }
  });

  it('no item has moveSpeed >= 0.5', () => {
    for (const item of items) {
      if (item.stats.moveSpeed !== undefined) {
        expect(
          item.stats.moveSpeed,
          `${item.slug}: moveSpeed must be < 0.5`,
        ).toBeLessThan(0.5);
      }
    }
  });

  it('epic items have at least one stat >= 20', () => {
    for (const item of items.filter((i) => i.rarity === 'epic')) {
      const statValues = Object.values(item.stats) as number[];
      const maxStat = statValues.length > 0 ? Math.max(...statValues) : 0;
      expect(
        maxStat,
        `${item.slug}: epic item must have at least one stat >= 20`,
      ).toBeGreaterThanOrEqual(20);
    }
  });

  it('legendary items have at least one stat >= 40', () => {
    for (const item of items.filter((i) => i.rarity === 'legendary')) {
      const statValues = Object.values(item.stats) as number[];
      const maxStat = statValues.length > 0 ? Math.max(...statValues) : 0;
      expect(
        maxStat,
        `${item.slug}: legendary item must have at least one stat >= 40`,
      ).toBeGreaterThanOrEqual(40);
    }
  });
});

describe('equipment — intro-tier coverage (levels 1-10)', () => {
  const INTRO_MAX_LEVEL = 10;
  const intro = items.filter((i) => i.minLevel <= INTRO_MAX_LEVEL);

  it('every slot has at least two pieces reachable by level 10', () => {
    for (const slot of SLOT) {
      const forSlot = intro.filter((i) => i.slot === slot);
      expect(
        forSlot.length,
        `slot ${slot} has ${forSlot.length} piece(s) at level <= ${INTRO_MAX_LEVEL}; the intro tier owes a full set`,
      ).toBeGreaterThanOrEqual(2);
    }
  });

  it('each weapon school has two main_hand options in the intro tier', () => {
    for (const school of ['physical', 'magical'] as const) {
      const weapons = intro.filter(
        (i) => i.slot === 'main_hand' && i.weaponSchool === school,
      );
      expect(
        weapons.length,
        `${school} builds have ${weapons.length} weapon(s) by level ${INTRO_MAX_LEVEL}; a weapon the build cannot equip is not an option`,
      ).toBeGreaterThanOrEqual(2);
    }
  });

  it('keeps the starter weapon a level-1 main_hand weapon', () => {
    // `startLife` grants and equips worn-dagger on every life, and the only
    // slot the server reads a weapon out of is main_hand. Reslotting it, or
    // putting it above level 1, would leave a new life swinging for the
    // one-damage floor with nothing raising an error.
    const starter = items.find((i) => i.slug === 'worn-dagger');
    expect(starter, 'worn-dagger is the granted starter weapon').toBeDefined();
    expect(starter?.slot).toBe('main_hand');
    expect(starter?.minLevel).toBe(1);
  });

  it('the intro tier spans level 1 to level 10 with no empty level', () => {
    for (let level = 1; level <= INTRO_MAX_LEVEL; level++) {
      const unlocked = items.filter((i) => i.minLevel === level);
      expect(
        unlocked.length,
        `no item unlocks at level ${level}; progression stalls there`,
      ).toBeGreaterThan(0);
    }
  });
});

describe('equipment — threat weighting by armor material', () => {
  // Five armor slots exist, so these deltas are what decide whether a full
  // set of a material draws attention or shrugs it off.
  const DELTA: Record<'cloth' | 'chain' | 'plate', number | undefined> = {
    cloth: -0.04,
    chain: undefined,
    plate: 0.06,
  };

  it('declares exactly its material\u2019s threat delta, and chain declares none', () => {
    const armored = items.filter(
      (i): i is ItemDef & { armorWeight: 'cloth' | 'chain' | 'plate' } =>
        i.armorWeight !== null,
    );
    expect(armored.length).toBeGreaterThan(0);
    for (const item of armored) {
      expect(
        item.stats.threatModifier,
        `${item.slug} (${item.armorWeight})`,
      ).toBe(DELTA[item.armorWeight]);
    }
  });

  it('lands a full set of each material at 0.80 / 1.00 / 1.30', () => {
    const fullSet = (delta: number) =>
      computeEffectiveStats(
        computeRaceBase(0),
        Array.from({ length: 5 }, () => ({
          statModifiers: { ...EMPTY_STAT_BLOCK, threatModifier: delta },
        })),
      ).threatModifier;

    expect(fullSet(-0.04)).toBeCloseTo(0.8, 6);
    expect(fullSet(0)).toBeCloseTo(1.0, 6);
    expect(fullSet(0.06)).toBeCloseTo(1.3, 6);
  });
});

describe('equipment — lore rules', () => {
  it('every item has a non-empty flavor string', () => {
    for (const item of items) {
      expect(item.flavor, `${item.slug}: missing flavor text`).toBeTruthy();
    }
  });
});

// Rejection-path coverage: every compliance-only assertion above proves the
// *shipped* content is legal; these prove the validator actually REJECTS a
// synthetic violation of each rule, not just that no violation happens to exist yet.

verifies(
  ConTraceables.CON_009_MAIN_HAND_ITEMS_REQUIRE_FULL_WEAPON_GEOMETRY_EVERYTHING_ELSE_FORBIDS_IT,
  () => {
    describe('CON-009 rejection path', () => {
      it('rejects a main_hand item missing weaponSchool', () => {
        const { valid, errors } = validateEquipment([
          validWeaponItem({ weaponSchool: null }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(
          /weaponSchool is required for main_hand/,
        );
      });

      it('rejects a non-main_hand item that sets weaponSchool', () => {
        const { valid, errors } = validateEquipment([
          validArmorItem({ weaponSchool: 'physical' }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(/weaponSchool must be null/);
      });
    });
  },
);

verifies(
  ConTraceables.CON_010_ARMOR_WEIGHT_IS_FORBIDDEN_ON_MAIN_HAND_AND_OFF_HAND_ITEMS,
  () => {
    describe('CON-010 rejection path', () => {
      it('rejects a main_hand item with a non-null armorWeight', () => {
        const { valid, errors } = validateEquipment([
          validWeaponItem({ armorWeight: 'plate' }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(/armorWeight must be null/);
      });
    });
  },
);

verifies(
  ConTraceables.CON_011_EPIC_ITEMS_NEED_A_STAT_OF_TWENTY_LEGENDARY_ITEMS_NEED_FORTY,
  () => {
    describe('CON-011 rejection path', () => {
      it('rejects an epic item whose max stat is just under 20', () => {
        const { valid, errors } = validateEquipment([
          validArmorItem({ rarity: 'epic', stats: { physicalDef: 19 } }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(
          /epic item must have at least one stat >= 20/,
        );
      });

      it('accepts an epic item whose max stat is exactly 20', () => {
        const { valid } = validateEquipment([
          validArmorItem({ rarity: 'epic', stats: { physicalDef: 20 } }),
        ]);
        expect(valid).toBe(true);
      });

      it('rejects a legendary item whose max stat is just under 40', () => {
        const { valid, errors } = validateEquipment([
          validArmorItem({ rarity: 'legendary', stats: { physicalDef: 39 } }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(
          /legendary item must have at least one stat >= 40/,
        );
      });
    });
  },
);

verifies(
  ConTraceables.CON_012_PER_ITEM_MOVESPEED_AND_EVASION_MODIFIERS_ARE_CAPPED,
  () => {
    describe('CON-012 rejection path', () => {
      it('rejects an item with moveSpeed at exactly 0.5 (the >= boundary)', () => {
        const { valid, errors } = validateEquipment([
          validArmorItem({ stats: { moveSpeed: 0.5 } }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(
          /moveSpeed is a multiplier and must be < 0.5/,
        );
      });

      it('accepts an item with moveSpeed just under 0.5', () => {
        const { valid } = validateEquipment([
          validArmorItem({ stats: { moveSpeed: 0.49 } }),
        ]);
        expect(valid).toBe(true);
      });

      it('rejects an item with evasion at exactly 0.20 (the >= boundary)', () => {
        const { valid, errors } = validateEquipment([
          validArmorItem({ stats: { evasion: 0.2 } }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(/evasion is capped at 0.20/);
      });
    });
  },
);

verifies(
  ConTraceables.CON_013_A_WIDE_MAIN_HAND_WEAPON_CAPS_ITS_TOTAL_DAMAGE_STATS_AT_TWENTY,
  () => {
    describe('CON-013 rejection path', () => {
      it('rejects a wide (width > 1.0) weapon with combined damage stats over 20', () => {
        const { valid, errors } = validateEquipment([
          validWeaponItem({
            geometryWidth: 1.8,
            stats: { weaponDamage: 15, magicAttack: 6 },
          }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(/power-vs-area/);
      });

      it('accepts a wide weapon whose combined damage stats are exactly 20 (the shipped Apprentice Staff boundary)', () => {
        const { valid } = validateEquipment([
          validWeaponItem({
            geometryWidth: 1.8,
            stats: { weaponDamage: 6, magicAttack: 14 },
          }),
        ]);
        expect(valid).toBe(true);
      });
    });
  },
);

/**
 * An affinity is the share of an attack stat a weapon passes through, so one is
 * its ceiling — above it the weapon is inventing power the character does not
 * have, and every number derived from `physicalAttack`/`magicAttack` stops
 * holding. Declaring `1.0` for both is allowed: that is an exceptional item,
 * and what it pays for the privilege is the power-vs-area cap's business.
 */
verifies(
  ConTraceables.CON_045_A_WEAPONS_OFF_SCHOOL_AFFINITY_STAYS_UNDER_ITS_ON_SCHOOL_ONE,
  () => {
    describe('CON-045 — declared weapon affinities', () => {
      it('accepts a weapon that declares both, which every weapon must', () => {
        expect(validateEquipment([validWeaponItem()]).valid).toBe(true);
      });

      it('refuses a weapon that declares neither', () => {
        for (const field of ['physicalAffinity', 'magicAffinity'] as const) {
          const { valid, errors } = validateEquipment([
            validWeaponItem({ [field]: null }),
          ]);
          expect(valid).toBe(false);
          expect(errors.join('\n')).toMatch(
            new RegExp(`${field} is required for main_hand`),
          );
        }
      });

      it('accepts the magic-favouring sword a single school cannot express', () => {
        const { valid } = validateEquipment([
          validWeaponItem({ physicalAffinity: 0.8, magicAffinity: 0.6 }),
        ]);
        expect(valid).toBe(true);
      });

      it('shipped weapons all declare their own pair', () => {
        for (const weapon of items.filter((i) => i.slot === 'main_hand')) {
          expect(weapon.physicalAffinity).toEqual(expect.any(Number));
          expect(weapon.magicAffinity).toEqual(expect.any(Number));
        }
      });

      it('accepts zero, a weapon that carries none of a school', () => {
        expect(
          validateEquipment([validWeaponItem({ magicAffinity: 0 })]).valid,
        ).toBe(true);
      });

      it('accepts one on an item, where the config default is refused', () => {
        expect(
          validateEquipment([
            validWeaponItem({ physicalAffinity: 1, magicAffinity: 1 }),
          ]).valid,
        ).toBe(true);
      });

      it('refuses an affinity above one', () => {
        const { valid, errors } = validateEquipment([
          validWeaponItem({ magicAffinity: 1.5 }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(/share of an attack stat/);
      });

      it('refuses a negative affinity', () => {
        expect(
          validateEquipment([validWeaponItem({ physicalAffinity: -0.1 })])
            .valid,
        ).toBe(false);
      });

      // Only the main-hand routes attack stats, so a boot claiming to boost
      // spells would be read by nothing — the quiet kind of lie.
      it('refuses an affinity on anything but a main-hand', () => {
        const { valid, errors } = validateEquipment([
          validArmorItem({ magicAffinity: 0.5 }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(
          /magicAffinity must be unset unless slot is main_hand/,
        );
      });
    });
  },
);

verifies(
  ConTraceables.CON_045_A_WEAPONS_OFF_SCHOOL_AFFINITY_STAYS_UNDER_ITS_ON_SCHOOL_ONE,
  () => {
    describe('CON-045 — the on-school side stays the stronger one', () => {
      it('refuses a physical weapon that passes more magic than physical', () => {
        const { valid, errors } = validateEquipment([
          validWeaponItem({
            weaponSchool: 'physical',
            physicalAffinity: 0.2,
            magicAffinity: 1,
          }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(/should declare that school instead/);
      });

      it('refuses the mirror of that on a magical weapon', () => {
        expect(
          validateEquipment([
            validWeaponItem({
              weaponSchool: 'magical',
              physicalAffinity: 0.9,
              magicAffinity: 0.5,
            }),
          ]).valid,
        ).toBe(false);
      });

      it('accepts a pair that keeps its own school ahead', () => {
        expect(
          validateEquipment([
            validWeaponItem({
              weaponSchool: 'physical',
              physicalAffinity: 0.8,
              magicAffinity: 0.6,
            }),
          ]).valid,
        ).toBe(true);
      });

      it('accepts an equal pair', () => {
        expect(
          validateEquipment([
            validWeaponItem({ physicalAffinity: 0.7, magicAffinity: 0.7 }),
          ]).valid,
        ).toBe(true);
      });

      it('accepts an off-school declaration equal to the on-school one', () => {
        expect(
          validateEquipment([
            validWeaponItem({ physicalAffinity: 1, magicAffinity: 1 }),
          ]).valid,
        ).toBe(true);
      });
    });
  },
);

/**
 * A per-item threat delta is a nudge that five armor pieces stack, not a
 * lever on the whole stat: past half a point on a single item the modifier
 * alone would decide who an enemy turns on, which is content writing the
 * targeting rule rather than weighting it.
 */
verifies(
  SwTraceables.SW_071_DAMAGE_DEALT_TO_AN_ENEMY_ACCUMULATES_THREAT_SCALED_BY_THE_ATTACKERS_THREAT_MODIFIER,
  () => {
    describe('threatModifier rejection path', () => {
      it('rejects a per-item delta under -0.5', () => {
        const { valid, errors } = validateEquipment([
          validArmorItem({ stats: { threatModifier: -0.6 } }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(/stats\.threatModifier/);
      });

      it('rejects a per-item delta over 0.5', () => {
        const { valid, errors } = validateEquipment([
          validArmorItem({ stats: { threatModifier: 0.6 } }),
        ]);
        expect(valid).toBe(false);
        expect(errors.join('\n')).toMatch(/stats\.threatModifier/);
      });

      it('accepts both ends of the bound, which the shipped deltas sit well inside', () => {
        expect(
          validateEquipment([
            validArmorItem({ stats: { threatModifier: -0.5 } }),
          ]).valid,
        ).toBe(true);
        expect(
          validateEquipment([
            validArmorItem({ stats: { threatModifier: 0.5 } }),
          ]).valid,
        ).toBe(true);
      });
    });
  },
);
