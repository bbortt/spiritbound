// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * index.ts — Spiritbound SpacetimeDB server module (vertical slice).
 *
 * Architecture rules (see .claude/skills/architect/SKILL.md):
 *   - Reducers are THIN SHELLS: validate → call pure rules fn → write rows.
 *   - All game logic lives in rules/ with no SpacetimeDB imports.
 *   - ctx.sender is the only trusted identity source — never trust args.
 *   - Tables hold STATE only; derived values (effectiveStats, slotCounts)
 *     are computed in rules/ and never stored.
 *
 * Vertical slice covers: account bootstrap, character lifecycle, personal spirit,
 * card collection, equipped hand, move, damage, permadeath, card retention, enemies.
 * Gear, location spirits, groups, dungeons, and sets are deferred to v2.
 */

import { schema, table, t, type ReducerExport } from 'spacetimedb/server';
import { SenderError } from 'spacetimedb/server';
import { ScheduleAt, Timestamp } from 'spacetimedb';

// @ts-ignore — JSON import resolved by esbuild; loader.ts (node:fs) is tree-shaken from this bundle
import cardsJson from '../../content/cards.json';
import { parseCards } from '../../content/validate';

// @ts-ignore — JSON import resolved by esbuild; the node:fs path in validateEquipment.ts
// (loadEquipment) is tree-shaken from this bundle since only parseEquipment is used here.
import equipmentJson from '../../content/equipment.json';
import { parseEquipment } from '../../content/validateEquipment';

// @ts-ignore — JSON import resolved by esbuild; the node:fs path in configLoader.ts
// is tree-shaken from this bundle since only parseConfig is used here.
import configJson from '../../content/config.json';
import { parseConfig } from '../../content/validateConfig';

// @ts-ignore — JSON import resolved by esbuild; zonesLoader.ts (node:fs) is tree-shaken from this bundle
import zonesJson from '../../content/zones.json';
import { parseZones } from '../../content/validateZones';

import {
  computeSpiritLevel,
  computeAttunementSlots,
  computeHandSlots,
  computeCharacterLevel,
  computeRetention,
  canSpiritHandle,
  rarityCeilingError,
  SACRIFICE_XP,
  type CardForRetention,
} from './rules/death';
import { decideConnection } from './rules/auth';
import { computeKillXpReward } from './rules/leveling';
import { computeKillMarks } from './rules/currency';
import { decideExpand, hasRoomForOne, startingSlots } from './rules/inventory';

import {
  resolveHit,
  resolveHeal,
  clampHealToMissingHp,
  decideCastCooldown,
} from './rules/combat';
import { resolveWeaponAffinities } from './rules/weaponAffinity';
import { EMPTY_STAT_BLOCK, type StatBlock } from './types';
import {
  computeEffectiveStats,
  computeRaceBase,
  wardSources,
} from './rules/stats';
import { pickLevelAndRarityGated } from './rules/drops';
import { computeEnemyStats } from './rules/enemyScaling';
import {
  computeRegenTick,
  hpWindowStartMicros,
  nothingToPay,
} from './rules/regen';
import {
  distSq,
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
  decideForcedTarget,
  TAUNT_FORCED_TARGET_SECONDS,
  type AggroCandidate,
  type ThreatChallenger,
  type ForcedTargetDecision,
} from './rules/enemyAi';
import {
  realizes,
  concerns,
  SwTraceables,
  ConTraceables,
  ArchTraceables,
  SysTraceables,
} from '../../src/clew/traceables/clew';

// ═══════════════════════════════════════════════════════════════════════════════
// SERVER CONFIG  (owned by the server OPERATOR — content/config.json)
// ═══════════════════════════════════════════════════════════════════════════════
//
// Balance dials — drop chances and rarity weights, XP tuning, ground-drop
// lifetime and pickup range, enemy AI ranges and speeds — are read once, here,
// at module init. A validation failure throws out of module initialisation and
// the module does not start: no defaults, no partial application.
//
// The pure rule modules in ./rules/ never import this; they take their tuning
// as parameters, and this file passes it in.
const CONFIG = concerns(
  [
    ArchTraceables.ARCH_010_CONFIG_JSON_IS_OPERATOR_TUNABLE_CARDS_AND_EQUIPMENT_JSON_ARE_CONTENT,
    ConTraceables.CON_016_AN_INVALID_CONFIG_REFUSES_TO_START_THE_MODULE,
  ] as const,
  parseConfig(configJson),
);

/** Microsecond forms of the configured durations, for the schedule/timestamp maths. */
const DROP_DESPAWN_US = BigInt(
  Math.round(CONFIG.drops.despawnSeconds * 1_000_000),
);
const ENEMY_RESPAWN_US = BigInt(
  Math.round(CONFIG.enemies.respawnSeconds * 1_000_000),
);
const REGEN_TICK_US = BigInt(Math.round(CONFIG.regen.tickSeconds * 1_000_000));
/** Squared pickup range, so the reducers can compare without a square root. */
const PICKUP_RANGE_SQ = CONFIG.drops.pickupRangePx * CONFIG.drops.pickupRangePx;

/**
 * The radius a telegraphed cast damages within, deliberately wider than the
 * distance the enemy walked to fire it, so that leaving the circle costs the
 * character their own position rather than one pixel. The config schema is
 * where that bound is enforced; rounding up rather than to nearest is what
 * keeps a ratio just above 1 from landing back on the stopping distance.
 *
 * It is written to `enemy.attackRangePx`, which `_fireCast` and the client's
 * telegraph both read as a radius while `decideChasing` reads the config key of
 * the same name as an approach distance. One column serving two meanings is the
 * thing `docs/GAME_DESIGN.md` calls out for splitting; deriving the radius here
 * is what keeps the two from silently becoming equal until it is.
 */
const ENEMY_CAST_RADIUS_PX = Math.ceil(
  CONFIG.enemies.attackRangePx * CONFIG.enemies.castRadiusRatio,
);

// ═══════════════════════════════════════════════════════════════════════════════
// CUSTOM SPACETIMEDB TYPES
// ═══════════════════════════════════════════════════════════════════════════════

const TStatBlock = t.object('StatBlock', {
  power: t.i32(),
  knowledge: t.i32(),
  health: t.i32(),
  will: t.i32(),
  agility: t.i32(),
  precision: t.i32(),
  maxHp: t.i32(),
  hpRegen: t.f32(),
  maxMp: t.i32(),
  mpRegen: t.f32(),
  moveSpeed: t.f32(),
  weaponDamage: t.i32(),
  physicalAttack: t.i32(),
  magicAttack: t.i32(),
  attackSpeed: t.f32(),
  castingSpeed: t.f32(),
  physicalCrit: t.f32(),
  magicCrit: t.f32(),
  accuracy: t.i32(),
  magicAccuracy: t.i32(),
  healingBoost: t.f32(),
  threatModifier: t.f32(),
  physicalDef: t.i32(),
  magicDef: t.i32(),
  evasion: t.f32(),
  parry: t.f32(),
  block: t.f32(),
  magicResist: t.f32(),
});

const TRarity = t.enum('Rarity', {
  common: t.unit(),
  uncommon: t.unit(),
  rare: t.unit(),
  epic: t.unit(),
  legendary: t.unit(),
});
const TCardType = t.enum('CardType', { active: t.unit(), passive: t.unit() });
const TPassiveKind = t.enum('PassiveKind', {
  ward: t.unit(),
  triggered: t.unit(),
  none: t.unit(),
});
// What an active card's cast DOES, as opposed to whether it is active at all.
// Content may omit the field, in which case the seeding path below writes
// `damage` — the value every card shipped before the column existed means.
const TEffectKind = t.enum('EffectKind', {
  damage: t.unit(),
  taunt: t.unit(),
  heal: t.unit(),
});
const TSchool = t.enum('DamageSchool', {
  physical: t.unit(),
  magical: t.unit(),
});
const TShape = t.enum('ShapeType', {
  cone: t.unit(),
  line: t.unit(),
  arc: t.unit(),
  circle: t.unit(),
});
const TAggroState = t.enum('AggroState', {
  idle: t.unit(),
  chasing: t.unit(),
  casting: t.unit(),
  cooldown: t.unit(),
  resetting: t.unit(),
});
const TArmorWeight = t.enum('ArmorWeight', {
  cloth: t.unit(),
  chain: t.unit(),
  plate: t.unit(),
});
const TItemCategory = t.enum('ItemCategory', {
  equipment: t.unit(),
  consumable: t.unit(),
  material: t.unit(),
  quest: t.unit(),
  revival: t.unit(),
  dungeon_key: t.unit(),
});
const TEquipSlot = t.enum('EquipSlot', {
  head: t.unit(),
  chest: t.unit(),
  hands: t.unit(),
  legs: t.unit(),
  boots: t.unit(),
  main_hand: t.unit(),
  off_hand: t.unit(),
  necklace: t.unit(),
  ring: t.unit(),
  earring: t.unit(),
});

// ═══════════════════════════════════════════════════════════════════════════════
// CONTENT TABLES  (static game data — written by tooling, read by everyone)
// ═══════════════════════════════════════════════════════════════════════════════

const zone = table(
  { name: 'zone', public: true },
  {
    zoneId: t.u32().primaryKey(),
    name: t.string(),
    minLevel: t.u32(),
    recommendedLevel: t.u32(),
    maxLevel: t.u32(),
    description: t.string(),
    // The remaining zones.json fields (population/director/boss/levelBands/
    // spawnRarities) stay server-side content; these two are here because the
    // client reads them off the row it already subscribes to.
    tutorialZone: t.bool(),
    masteredMessage: t.option(t.string()),
  },
);

const cardDefinition = table(
  {
    name: 'card_definition',
    public: true,
    indexes: [{ accessor: 'slug', algorithm: 'btree', columns: ['slug'] }],
    constraints: [
      {
        name: 'card_definition_slug_key',
        constraint: 'unique',
        columns: ['slug'],
      },
    ],
  },
  {
    cardDefId: t.u32().primaryKey(),
    slug: t.string(),
    name: t.string(),
    rarity: TRarity,
    cardType: TCardType,
    passiveKind: TPassiveKind,
    // Optional because SpacetimeDB cannot add a required column with no
    // default onto a table that already has rows: a database seeded before
    // this column existed has nothing to fill it with. Rows written before it
    // read as unset and are treated as `damage` at the one place the cast
    // reads it — see _resolveCastHit.
    effectKind: t.option(TEffectKind),
    scalingSchool: TSchool,
    baseShape: TShape,
    basePower: t.f32(),
    baseCooldown: t.f32(),
    mpCost: t.i32(),
    minCharacterLevel: t.u32(),
    flavor: t.string(),
    // Wards only; unset adds nothing. The default is what lets a database that
    // already has cards take the column.
    statModifiers: t.option(TStatBlock).default(undefined),
  },
);

const itemDefinition = table(
  {
    name: 'item_definition',
    public: true,
    indexes: [{ accessor: 'slug', algorithm: 'btree', columns: ['slug'] }],
    constraints: [
      {
        name: 'item_definition_slug_key',
        constraint: 'unique',
        columns: ['slug'],
      },
    ],
  },
  {
    itemDefId: t.u64().primaryKey().autoInc(),
    slug: t.string(),
    name: t.string(),
    rarity: TRarity,
    minLevel: t.u32(), // level-gates item drops, mirrors CardDefinition.minCharacterLevel
    category: TItemCategory,
    slot: t.option(TEquipSlot), // null unless EQUIPMENT
    armorWeight: t.option(TArmorWeight), // armor pieces only
    weaponSchool: t.option(TSchool), // main_hand weapons only
    // How much of each school's attack stat this weapon carries. Content
    // validation requires both of every main_hand item, so a live row has them;
    // the option is for the non-weapons that have neither, and for rows written
    // before the columns existed.
    physicalAffinity: t.option(t.f32()), // main_hand weapons only
    magicAffinity: t.option(t.f32()), // main_hand weapons only
    geometryShape: t.option(TShape), // main_hand weapons only
    geometryWidth: t.option(t.f32()), // main_hand weapons only
    geometryRange: t.option(t.f32()), // main_hand weapons only
    statModifiers: TStatBlock, // additive stats this item grants
    flavor: t.string(),
  },
);

// ═══════════════════════════════════════════════════════════════════════════════
// ACCOUNT-LEVEL TABLES  (survive permadeath)
// ═══════════════════════════════════════════════════════════════════════════════

const accountProgress = concerns(
  ConTraceables.CON_041_MARKS_LIVE_ON_THE_CHARACTER_ROW_AND_NEVER_ON_ACCOUNT_PROGRESS,
  table(
    { name: 'account_progress', public: true },
    {
      accountIdentity: t.identity().primaryKey(),
      totalXpAllLives: t.u64(),
      tutorialCompleted: t.bool(),
      prologueSeen: t.bool(),
      unlockedMilestoneIds: t.array(t.u32()),
    },
  ),
);

const personalSpirit = table(
  { name: 'personal_spirit', public: true },
  {
    accountIdentity: t.identity().primaryKey(),
    name: t.string(),
    level: t.u32(),
    bondXp: t.u64(),
  },
);

const cardInstance = table(
  {
    name: 'card_instance',
    public: true,
    indexes: [
      { accessor: 'by_owner', algorithm: 'btree', columns: ['ownerIdentity'] },
    ],
  },
  {
    cardInstanceId: t.u64().primaryKey().autoInc(),
    ownerIdentity: t.identity(),
    cardDefId: t.u32(),
    mergeLevel: t.u32(),
    attuned: t.bool(),
  },
);

// ═══════════════════════════════════════════════════════════════════════════════
// CHARACTER-LEVEL TABLES  (lost on permadeath)
// ═══════════════════════════════════════════════════════════════════════════════

const character = concerns(
  ConTraceables.CON_041_MARKS_LIVE_ON_THE_CHARACTER_ROW_AND_NEVER_ON_ACCOUNT_PROGRESS,
  table(
    {
      name: 'character',
      public: true,
      indexes: [
        {
          accessor: 'by_account',
          algorithm: 'btree',
          columns: ['accountIdentity'],
        },
        { accessor: 'by_zone', algorithm: 'btree', columns: ['zoneId'] },
      ],
    },
    {
      characterId: t.u64().primaryKey().autoInc(),
      accountIdentity: t.identity(),
      level: t.u32(),
      xp: t.u64(),
      // The life's money. Character-owned like the gear it buys, so it is
      // created at zero with every life and destroyed with the character it
      // was carried by — there is deliberately no account-level copy.
      marks: t.u64(),
      // How many item slots this character's bag holds, widened a row at a time
      // with the marks above. Counted in slots rather than rows so the only
      // place that knows a row's width is the config, and character-owned for
      // the same reason the marks are: the rows a life bought die with it.
      bagSlots: t.u32(),
      zoneId: t.u32(),
      posX: t.f32(),
      posY: t.f32(),
      currentHp: t.i32(),
      currentMp: t.i32(),
      alive: t.bool(),
      createdAt: t.timestamp(),
      diedAt: t.option(t.timestamp()),
      lastLevelUpAt: t.option(t.timestamp()), // client watches this to trigger the level-up effect
      // The out-of-combat gate's clock: stamped by damage dealt or taken. Unset
      // means "has never fought", which counts as out of combat.
      lastCombatAt: t.option(t.timestamp()),
      // How far each resource's regeneration has been paid up to. Separate
      // because the two rates pay for different spans of time, and because HP's
      // accrual is gated while MP's is not.
      lastHpRegenAt: t.timestamp(),
      lastMpRegenAt: t.timestamp(),
    },
  ),
);

const equippedCard = table(
  {
    name: 'equipped_card',
    public: true,
    indexes: [
      {
        accessor: 'by_character',
        algorithm: 'btree',
        columns: ['characterId'],
      },
    ],
  },
  {
    equippedCardId: t.u64().primaryKey().autoInc(),
    characterId: t.u64(),
    cardInstanceId: t.u64(),
    slotType: TCardType,
    slotIndex: t.u32(),
  },
);

/**
 * When a character last fired each card definition — the server's own clock for
 * the cooldown the client has always drawn but never had to obey.
 *
 * Keyed by the card *definition*, not the equipped row and not the instance. An
 * `equipped_card` key would be reset by unequipping and re-equipping, and an
 * instance key by swapping in a second copy of the same card; both are ordinary
 * reducer calls, so either would leave the gate as advisory as the client's own
 * timer.
 *
 * This key can only agree with the client's one-timer-per-slot display because
 * a definition occupies at most one slot: `equipCard` rejects a card already in
 * the hand. The two rules hold each other up — let a card into two slots again
 * and this key starts refusing a bar the client draws as ready.
 *
 * One gap is still open and is the client's to close: `GameScene` keys a cast
 * controller by slot index, with a signature that does not include the card,
 * so unequipping a card and equipping it again inside its own cooldown hands
 * back a ready bar while this row still refuses — and the refusal is swallowed,
 * since a failed reducer only reaches `console.error`. The hand can only be
 * changed at a spirit, which is what keeps it narrow.
 *
 * Only `lastCastAt` is stored, not a ready-at instant: the cooldown then comes
 * off the definition every time it is read, so a content change to
 * `cooldownSeconds` applies to cards already in flight rather than only to the
 * next cast after it.
 *
 * Private. Nothing on the client reads it — the client runs its own timer off
 * `card_definition.baseCooldown`, and this table exists to be the authority
 * behind that display, not a second copy of it.
 */
/**
 * Who published this database. `init`'s sender is the database's owner, and it
 * is the only identity this module can recognise as privileged without a login
 * service: every player identity is minted anonymously by whoever asks.
 *
 * Not public: a client never reads it, and the gate below asks the index
 * whether the caller *is* the owner rather than handing the row out.
 */
const moduleOwner = table(
  { name: 'module_owner' },
  { ownerIdentity: t.identity().primaryKey() },
);

const cardCooldown = table(
  {
    name: 'card_cooldown',
    indexes: [
      {
        accessor: 'by_character',
        algorithm: 'btree',
        columns: ['characterId'],
      },
    ],
  },
  {
    cardCooldownId: t.u64().primaryKey().autoInc(),
    characterId: t.u64(),
    // u32 to match `card_definition.cardDefId`. Column widths here are not
    // cosmetic: a u64 column takes that id — a plain JS number, not a bigint —
    // and the serializer rejects it with "Cannot convert 1 to a BigInt", which
    // the reducer reports as a fatal error naming no column at all.
    cardDefId: t.u32(),
    lastCastAt: t.timestamp(),
  },
);

/** Physical item owned by a CHARACTER (not account) — destroyed on death, the body. */
const itemInstance = realizes(
  ArchTraceables.ARCH_001_ITEM_TABLES_PUBLIC_WITH_CLIENT_SIDE_OWNERSHIP_FILTER,
  table(
    {
      name: 'item_instance',
      public: true,
      indexes: [
        {
          accessor: 'by_character',
          algorithm: 'btree',
          columns: ['ownerCharacterId'],
        },
      ],
    },
    {
      itemInstanceId: t.u64().primaryKey().autoInc(),
      ownerCharacterId: t.u64(),
      itemDefId: t.u64(),
      quantity: t.u32(), // 1 for equipment, stackable for consumables
    },
  ),
);

const equippedItem = realizes(
  ArchTraceables.ARCH_001_ITEM_TABLES_PUBLIC_WITH_CLIENT_SIDE_OWNERSHIP_FILTER,
  table(
    {
      name: 'equipped_item',
      public: true,
      indexes: [
        {
          accessor: 'by_character',
          algorithm: 'btree',
          columns: ['characterId'],
        },
      ],
    },
    {
      equippedItemId: t.u64().primaryKey().autoInc(),
      characterId: t.u64(),
      itemInstanceId: t.u64(),
      slot: TEquipSlot,
      slotOrdinal: t.u32(), // 0/1 for the two rings & two earrings
    },
  ),
);

// ═══════════════════════════════════════════════════════════════════════════════
// LOOT TABLES
// ═══════════════════════════════════════════════════════════════════════════════

/** Ground drop — spawned on enemy death, despawned after 60 s or on pickup. */
const cardDrop = table(
  {
    name: 'card_drop',
    public: true,
    indexes: [{ accessor: 'by_zone', algorithm: 'btree', columns: ['zoneId'] }],
  },
  {
    dropId: t.u64().primaryKey().autoInc(),
    cardDefId: t.u32(),
    zoneId: t.u32(),
    posX: t.f32(),
    posY: t.f32(),
    createdAt: t.timestamp(),
  },
);

/** Ground drop — spawned on enemy death, despawned after 60 s or on pickup. */
const itemDrop = table(
  {
    name: 'item_drop',
    public: true,
    indexes: [{ accessor: 'by_zone', algorithm: 'btree', columns: ['zoneId'] }],
  },
  {
    itemDropId: t.u64().primaryKey().autoInc(),
    itemDefId: t.u64(),
    zoneId: t.u32(),
    posX: t.f32(),
    posY: t.f32(),
    createdAt: t.timestamp(),
  },
);

// ═══════════════════════════════════════════════════════════════════════════════
// ENEMY TABLES
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Enemy — server-authoritative mob state.
 * Chases players within aggro range, casts a telegraphed AoE in attack range,
 * and resets back to its spawn point (healing as it goes) if it loses its target.
 * spawnX/spawnY stores the original position so the respawn/reset logic can reset.
 */
const enemy = realizes(
  ArchTraceables.ARCH_012_ENEMY_RARITY_AND_BOSS_FLAG_ARE_COLUMNS_ON_THE_FLAT_ENEMY_ROW,
  table(
    {
      name: 'enemy',
      public: true,
      indexes: [
        { accessor: 'by_zone', algorithm: 'btree', columns: ['zoneId'] },
      ],
    },
    {
      enemyId: t.u64().primaryKey().autoInc(),
      zoneId: t.u32(),
      /** Set on spawn. Drives the XP reward and the drop-pool level gate. */
      level: t.u32(),
      /**
       * The second difficulty axis beside level: scales maxHp/damage through
       * computeEnemyStats and raises the drop table's floor through
       * shiftRarityWeightsForMob. Nothing rolls this at spawn time yet — every
       * enemy is seeded `common` until the spawn director lands.
       */
      rarity: TRarity,
      /** Zone-boss marker. No boss spawns yet; the boss cycle owns this. */
      isBoss: t.bool(),
      posX: t.f32(),
      posY: t.f32(),
      spawnX: t.f32(),
      spawnY: t.f32(),
      currentHp: t.i32(),
      maxHp: t.i32(),
      alive: t.bool(),
      damagePerHit: t.i32(),
      attackRangePx: t.f32(),
      attackCooldownSeconds: t.f32(),
      lastAttackAt: t.option(t.timestamp()),
      /**
       * The swing's own clock, separate from lastAttackAt's: the two run at
       * different cadences and an enemy swings while its cast is still cooling.
       * Unset reads as ready rather than as owing a cadence never started; the
       * first act after arriving is still the telegraph, because the cast's own
       * null clock reports ready too.
       */
      lastBasicAttackAt: t.option(t.timestamp()),
      aggroState: TAggroState,
      targetCharacterId: t.option(t.u64()),
      lastSeenTargetAt: t.option(t.timestamp()),
      castStartedAt: t.option(t.timestamp()),
      castDurationSeconds: t.f32(),
      castShape: TShape,
      castDamage: t.i32(),
      /**
       * Who a taunt has told this enemy to attack, and until when. Read ahead
       * of the re-target decision and of the `idle` acquisition alike, which
       * is what makes a taunt a way to *start* a fight and not only to move
       * one — see `decideForcedTarget` for the gate that decides whether the
       * window may be used at all.
       *
       * Optional because both columns are added to a table that already has
       * rows, the same way `enemy_threat.damageThreat` and
       * `card_definition.effectKind` were: an existing row reads as no forced
       * target, which is exactly the behaviour it was written under.
       */
      forcedTargetCharacterId: t.option(t.u64()).default(undefined),
      /**
       * The instant the forced target stops counting. Optional for the same
       * reason as the id; the gate reads an unset expiry as already past, so a
       * row written before either column existed can never hold an enemy
       * forever.
       */
      forcedTargetUntil: t.option(t.timestamp()).default(undefined),
    },
  ),
);

/**
 * One row per (enemy, character) pair: how much damage that character has
 * dealt to that enemy, scaled by the attacker's threatModifier. Written by
 * damage resolution and by a taunt, read by enemyTick's re-target decision,
 * and deleted wholesale when the enemy dies, when it enters `resetting`, and
 * when a reset finishes — threat does not decay inside a life, so the row
 * set's only bound is the enemy's own lifespan.
 * No fight *start* clears it: acquisition out of `idle` deliberately leaves
 * whatever somebody banked on the enemy where it stands, which is why a
 * taunt's parity figure has to be written after the initialisation it runs
 * rather than before it.
 */
const enemyThreat = table(
  {
    name: 'enemy_threat',
    // Public because the ledger is read off the wire twice: the integration
    // suite asserts the exact figure a cast banked, and the threat meter this
    // feature exists to feed has to show a group its own standing. Server
    // reducers would not need it — privacy here would only hide the table from
    // its own readers. It owes row-level security for the same reason
    // item_instance and equipped_item do; see ARCHITECTURE.md.
    public: true,
    indexes: [
      {
        accessor: 'by_enemy',
        algorithm: 'btree',
        columns: ['enemyId'],
      },
    ],
  },
  {
    threatId: t.u64().primaryKey().autoInc(),
    enemyId: t.u64(),
    characterId: t.u64(),
    threat: t.f32(),
    /**
     * The part of `threat` this character earned by dealing damage. A taunt
     * raises `threat` and leaves this alone, which is what stops two taunters
     * compounding each other's figures: the taunt rule measures the next
     * challenger from here, so it can never read back a figure a taunt wrote.
     *
     * Optional because the column is added to a table that already has rows,
     * the same way `card_definition.effectKind` was. A row written before it
     * existed reads as zero rather than as its `threat`, so a taunt against an
     * enemy already mid-fight at deploy reads no damage standing until the
     * next hit lands — bounded by the ledger delete that every death, reset
     * and acquisition already performs.
     */
    damageThreat: t.option(t.f32()),
  },
);

// Row schema for card-drop cleanup schedule
const cardDropCleanupRow = t.row({
  scheduledId: t.u64().primaryKey().autoInc(),
  scheduledAt: t.scheduleAt(),
});

// Fires every 10 s; deletes drops older than 60 s.
const cardDropCleanupSchedule = table(
  {
    name: 'card_drop_cleanup_schedule',
    scheduled: (): ReducerExport<any, any> => cardDropCleanup,
  },
  cardDropCleanupRow,
);

// Row schema for the resource-regeneration schedule.
const resourceRegenRow = t.row({
  scheduledId: t.u64().primaryKey().autoInc(),
  scheduledAt: t.scheduleAt(),
});

// One global repeating schedule — not one per character, and deliberately not
// folded into enemyTick, whose 500 ms cadence belongs to chase/telegraph AI
// and whose per-enemy walk would stop healing a zone with nothing in it.
const resourceRegenSchedule = table(
  {
    name: 'resource_regen_schedule',
    scheduled: (): ReducerExport<any, any> => resourceRegen,
  },
  resourceRegenRow,
);

// Row schemas extracted to break the forward/backward type-reference cycle:
// table references reducer (via thunk), reducer references row schema (explicit).
// Using the same RowBuilder object for both ensures the SDK deduplicates the type
// and produces (0: &N) in the module definition — which is what SpacetimeDB expects.
const enemyTickRow = t.row({
  scheduledId: t.u64().primaryKey().autoInc(),
  scheduledAt: t.scheduleAt(),
});
const enemyRespawnRow = t.row({
  scheduledId: t.u64().primaryKey().autoInc(),
  scheduledAt: t.scheduleAt(),
  enemyId: t.u64(),
});

// Repeating schedule: fires enemyTick every 500 ms (Interval keeps the row alive).
const enemyTickSchedule = table(
  {
    name: 'enemy_tick_schedule',
    scheduled: (): ReducerExport<any, any> => enemyTick,
  },
  enemyTickRow,
);

// One-shot schedule: fires respawnEnemy once 15 s after enemy death (Time deletes row after fire).
const enemyRespawnSchedule = table(
  {
    name: 'enemy_respawn_schedule',
    scheduled: (): ReducerExport<any, any> => respawnEnemy,
  },
  enemyRespawnRow,
);

// ═══════════════════════════════════════════════════════════════════════════════
// SCHEMA
// ═══════════════════════════════════════════════════════════════════════════════

const db = schema({
  zone,
  moduleOwner,
  cardDefinition,
  itemDefinition,
  accountProgress,
  personalSpirit,
  cardInstance,
  character,
  equippedCard,
  cardCooldown,
  itemInstance,
  equippedItem,
  cardDrop,
  itemDrop,
  enemy,
  enemyThreat,
  enemyTickSchedule,
  enemyRespawnSchedule,
  cardDropCleanupSchedule,
  resourceRegenSchedule,
});

export default db;

// Validate card data at module load — module refuses to start if cards.json is invalid.
// In Node.js contexts use loadCards() from content/validate; here we bundle the JSON statically.
const CARD_DEFS = parseCards(cardsJson as unknown[]);

// Validate equipment data at module load — module refuses to start if equipment.json is invalid.
const ITEM_DEFS = parseEquipment(equipmentJson as unknown[]);

// Validate zone data at module load — module refuses to start if zones.json is invalid.
const ZONE_DEFS = parseZones(zonesJson as unknown[]);

// An item's `stats` in equipment.json is a partial StatBlock (only the fields it grants).
// Missing fields default to 0 — these are additive MODIFIERS, not a character's base stats,
// so (unlike a fresh character) an absent multiplier field means "no change", not "1.0".
const ZERO_STAT_MODIFIERS: StatBlock = {
  power: 0,
  knowledge: 0,
  health: 0,
  will: 0,
  agility: 0,
  precision: 0,
  maxHp: 0,
  hpRegen: 0,
  maxMp: 0,
  mpRegen: 0,
  moveSpeed: 0,
  weaponDamage: 0,
  physicalAttack: 0,
  magicAttack: 0,
  attackSpeed: 0,
  castingSpeed: 0,
  physicalCrit: 0,
  magicCrit: 0,
  accuracy: 0,
  magicAccuracy: 0,
  healingBoost: 0,
  threatModifier: 0,
  physicalDef: 0,
  magicDef: 0,
  evasion: 0,
  parry: 0,
  block: 0,
  magicResist: 0,
};

// ═══════════════════════════════════════════════════════════════════════════════
// LIFECYCLE HOOKS
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Refuses a connection that is not one of ours.
 *
 * SpacetimeDB has already verified the token's signature against whatever
 * issuer the token itself named, and derived `Identity` from `iss` and `sub`.
 * What it has not done is care *which* issuer, and it never looks at `aud` at
 * all — so a correctly signed Google token authenticates, and a token the
 * right issuer minted for a different application does too. This is the only
 * place that can be refused.
 *
 * This covers HTTP as well as the WebSocket, which is more than it looks.
 * Tested against a published module: with the gate on, a reducer call and a
 * SQL query over REST, carrying a host-minted token, both answer
 * `403 issuer is not allowed: localhost`. A REST call is a connection and
 * runs this hook, so the reverse proxy's path allowlist is a second line
 * rather than the only one.
 *
 * That is also why `content/config.json` ships with `requireLogin` off: the
 * integration suite acts entirely through REST identities minted by the host,
 * whose issuer is `localhost` and is not on any real allowlist, so an
 * enforcing default refuses every test and every local publish.
 */
const _requireAllowedIssuer = realizes(
  ConTraceables.CON_054_A_CONNECTION_MUST_CARRY_A_TOKEN_FROM_AN_ALLOWED_ISSUER_FOR_THIS_AUDIENCE,
  function _requireAllowedIssuer(ctx: any): void {
    const decision = decideConnection(CONFIG.auth, {
      isInternal: Boolean(ctx.senderAuth?.isInternal),
      // The publisher's own identity. Server-issued, so it can never be on
      // the allowlist — without this the operator loses `seed_*` and
      // `grant_xp` the moment login is enforced, because this hook runs
      // before `_requireOwner` gets to see the sender.
      isOwner: Boolean(ctx.db.moduleOwner?.ownerIdentity.find(ctx.sender)),
      jwt: ctx.senderAuth?.jwt
        ? {
            issuer: ctx.senderAuth.jwt.issuer,
            audience: ctx.senderAuth.jwt.audience ?? [],
          }
        : null,
    });
    if (!decision.allowed) throw new SenderError(decision.reason);
  },
);

export const onConnect = db.clientConnected((ctx) => {
  // Before anything else, and before any row is written: a refused connection
  // must not leave an `accountProgress` row behind for an identity that was
  // never allowed in.
  _requireAllowedIssuer(ctx);

  // Repeating schedules are backfilled here, not only in `init`: `init` runs
  // once per database, on its very first publish, so a schedule added to this
  // module later never starts on a database that already exists. Regen shipped
  // that way and was dead until its row was inserted by hand.
  _ensureRepeatingSchedules(ctx);
  _reconcileSpiritLevel(ctx);
  // A column added after a database was seeded reaches its existing rows as
  // unset and stays that way, because `init` never runs again. Wards read
  // `statModifiers`, so on a database seeded before this one they would add
  // nothing at all and the tooltip would still quote the number.
  if (_cardsNeedBackfill(ctx)) _doSeedCards(ctx);

  const existing = ctx.db.accountProgress.accountIdentity.find(ctx.sender);
  if (!existing) {
    ctx.db.accountProgress.insert({
      accountIdentity: ctx.sender,
      totalXpAllLives: 0n,
      tutorialCompleted: false,
      prologueSeen: false,
      unlockedMilestoneIds: [],
    });
  }
});

/**
 * Re-derive this account's spirit level from its bond XP.
 *
 * `personalSpirit.level` is stored, not computed on read, and `sacrificeCard`
 * is its only writer — so retuning `computeSpiritLevel` leaves every existing
 * spirit on the old curve until its owner happens to burn another card, and
 * the correction then lands as a cliff mid-session rather than at login.
 * Hand slots, attunement budgets and the rarity ceiling all read `level`, so
 * the stale column is what every later gate is measured against.
 *
 * Writing only on disagreement keeps this free for the common case, where the
 * stored level already matches.
 *
 * shortcut: this corrects the number, not the hand already built on it. A
 * spirit whose level drops keeps every card it equipped under the old caps —
 * `equippedCard` is written only by equipCard/unequipCard and cleared on
 * death, so an over-cap hand is grandfathered until the character dies, which
 * under permadeath is the next death rather than forever. Upgrade this to
 * trim the hand here once there is a decision about *which* cards a shrinking
 * budget should drop; picking silently is worse than grandfathering.
 */
function _reconcileSpiritLevel(ctx: any): void {
  const spirit = ctx.db.personalSpirit.accountIdentity.find(ctx.sender);
  if (!spirit) return;

  const derived = computeSpiritLevel(spirit.bondXp);
  if (derived === spirit.level) return;

  ctx.db.personalSpirit.accountIdentity.update({ ...spirit, level: derived });
}

/**
 * Insert each repeating schedule's row unless it already has one — the
 * schedule equivalent of the seeders' upsert-by-slug, and safe to re-run for
 * the same reason.
 *
 * One-shot schedules (`enemyRespawnSchedule`) are deliberately absent: their
 * rows are inserted per event and deleted when they fire, so an empty table is
 * the correct resting state rather than a missing schedule.
 */
function _ensureRepeatingSchedules(ctx: any): void {
  if ([...ctx.db.enemyTickSchedule].length === 0) {
    ctx.db.enemyTickSchedule.insert({
      scheduledId: 0n,
      scheduledAt: ScheduleAt.interval(500_000n), // fire every 500 ms
    });
  }
  if ([...ctx.db.cardDropCleanupSchedule].length === 0) {
    ctx.db.cardDropCleanupSchedule.insert({
      scheduledId: 0n,
      scheduledAt: ScheduleAt.interval(10_000_000n), // fire every 10 s
    });
  }
  if ([...ctx.db.resourceRegenSchedule].length === 0) {
    ctx.db.resourceRegenSchedule.insert({
      scheduledId: 0n,
      // From the operator's dial rather than a literal: the rates are per
      // second, so the tick only decides how coarsely a second is paid out and
      // can be retuned without touching a single rate.
      //
      // shortcut: the dial is only read when the row is created, so retuning
      // regen.tickSeconds does not reach a database that already has one —
      // delete the row and reconnect, or republish onto a fresh database.
      // Upgrade this to compare the stored interval and update in place when
      // tickSeconds becomes something an operator retunes on a live server.
      scheduledAt: ScheduleAt.interval(REGEN_TICK_US),
    });
  }
}

/**
 * Refuses a caller that is not this database's owner.
 *
 * For the reducers that exist to make tests deterministic: they spawn enemies,
 * grant XP and conjure item drops, none of which a player may do. A scheduled
 * reducer or procedure calls as the database itself, which is allowed, because
 * that is the module acting on its own behalf.
 */
const _requireOwner = realizes(
  SwTraceables.SW_096_THE_TEST_SHAPED_REDUCERS_ARE_FOR_THE_DATABASES_OWNER_ONLY,
  function _requireOwner(ctx: any, reducer: string): void {
    if (ctx.senderAuth?.isInternal) return;
    if (ctx.db.moduleOwner.ownerIdentity.find(ctx.sender)) return;
    throw new SenderError(
      `${reducer} is a test hook and only this database's owner may call it`,
    );
  },
);

/** Runs once when the module is first published. Seeds cards/items/zones + enemies and starts the damage ticker. */
export const init = db.init((ctx) => {
  // `init` is the one place the owner is knowable: its sender is the identity
  // that published the database. It runs once per database, so a database
  // published before this table existed has no owner row and the reducers
  // below stay shut until it is published fresh.
  ctx.db.moduleOwner.insert({ ownerIdentity: ctx.sender });
  _doSeedCards(ctx);
  _doSeedItems(ctx);
  _doSeedZones(ctx);
  _seedZone1Enemies(ctx);
  _ensureRepeatingSchedules(ctx);
});

// ═══════════════════════════════════════════════════════════════════════════════
// REDUCERS — card seeding
// ═══════════════════════════════════════════════════════════════════════════════

const _doSeedCards = realizes(
  SwTraceables.SW_030_SEEDING_UPSERTS_CONTENT_BY_SLUG_RE_RUNNING_IS_ALWAYS_SAFE,
  function _doSeedCards(ctx: any): void {
    let inserted = 0;
    let updated = 0;

    for (let i = 0; i < CARD_DEFS.length; i++) {
      const card = CARD_DEFS[i];
      const cardDefId = i + 1; // stable 1-based ID; slug is the idempotency key

      const rowData = {
        slug: card.slug,
        name: card.name,
        rarity: { tag: card.rarity },
        cardType: { tag: card.type },
        passiveKind: { tag: card.passiveKind ?? 'none' },
        effectKind: { tag: card.effectKind ?? 'damage' },
        scalingSchool: { tag: card.school },
        baseShape: { tag: card.shape },
        basePower: card.basePower,
        baseCooldown: card.cooldownSeconds,
        mpCost: card.mpCost,
        minCharacterLevel: card.minLevel,
        flavor: card.flavor,
        statModifiers: card.stats && { ...ZERO_STAT_MODIFIERS, ...card.stats },
      };

      const existing = ctx.db.cardDefinition.slug.find(card.slug);
      if (existing) {
        ctx.db.cardDefinition.cardDefId.update({
          cardDefId: existing.cardDefId,
          ...rowData,
        });
        updated++;
      } else {
        ctx.db.cardDefinition.insert({ cardDefId, ...rowData });
        inserted++;
      }
    }

    console.log(`[seedCards] ${inserted} inserted, ${updated} updated`);
  },
);

/**
 * Whether any card row predates the `statModifiers` column.
 *
 * Only a card that actually carries stats can be wrong: one with none reads
 * as unset whether or not the column existed, and re-seeding it would change
 * nothing. Cheap enough to ask on every connection, and it keeps the backfill
 * from rewriting rows that are already correct.
 */
function _cardsNeedBackfill(ctx: any): boolean {
  return CARD_DEFS.some((card) => {
    if (!card.stats) return false;
    const row = ctx.db.cardDefinition.slug.find(card.slug);
    return !!row && row.statModifiers == null;
  });
}

/**
 * seedCards — upserts all cards from content/cards.json into cardDefinition.
 * TODO: restrict to module owner identity before shipping to production.
 */
export const seedCards = db.reducer({}, (ctx) => {
  _requireOwner(ctx, 'seed_cards');
  _doSeedCards(ctx);
});

// ═══════════════════════════════════════════════════════════════════════════════
// REDUCERS — item seeding
// ═══════════════════════════════════════════════════════════════════════════════

const _doSeedItems = realizes(
  SwTraceables.SW_030_SEEDING_UPSERTS_CONTENT_BY_SLUG_RE_RUNNING_IS_ALWAYS_SAFE,
  function _doSeedItems(ctx: any): void {
    let inserted = 0;
    let updated = 0;

    for (const item of ITEM_DEFS) {
      const rowData = {
        slug: item.slug,
        name: item.name,
        rarity: { tag: item.rarity },
        minLevel: item.minLevel,
        category: { tag: item.category },
        slot: item.slot ? { tag: item.slot } : undefined,
        armorWeight: item.armorWeight ? { tag: item.armorWeight } : undefined,
        weaponSchool: item.weaponSchool
          ? { tag: item.weaponSchool }
          : undefined,
        // `?? undefined` rather than a truthiness check: 0.0 is a meaningful
        // affinity — a weapon that carries none of a school — and would be
        // thrown away as absent, which resolves to the off-school default
        // instead and makes the item quietly better than it declared.
        physicalAffinity: item.physicalAffinity ?? undefined,
        magicAffinity: item.magicAffinity ?? undefined,
        geometryShape: item.geometryShape
          ? { tag: item.geometryShape }
          : undefined,
        geometryWidth: item.geometryWidth ?? undefined,
        geometryRange: item.geometryRange ?? undefined,
        statModifiers: { ...ZERO_STAT_MODIFIERS, ...item.stats },
        flavor: item.flavor,
      };

      const existing = ctx.db.itemDefinition.slug.find(item.slug);
      if (existing) {
        ctx.db.itemDefinition.itemDefId.update({
          itemDefId: existing.itemDefId,
          ...rowData,
        });
        updated++;
      } else {
        ctx.db.itemDefinition.insert({ itemDefId: 0n, ...rowData });
        inserted++;
      }
    }

    console.log(`[seedItems] ${inserted} inserted, ${updated} updated`);
  },
);

/**
 * seedItems — upserts all items from content/equipment.json into itemDefinition.
 * TODO: restrict to module owner identity before shipping to production.
 */
export const seedItems = db.reducer({}, (ctx) => {
  _requireOwner(ctx, 'seed_items');
  _doSeedItems(ctx);
});

// ═══════════════════════════════════════════════════════════════════════════════
// REDUCERS — zone seeding
// ═══════════════════════════════════════════════════════════════════════════════

const _doSeedZones = realizes(
  SwTraceables.SW_030_SEEDING_UPSERTS_CONTENT_BY_SLUG_RE_RUNNING_IS_ALWAYS_SAFE,
  function _doSeedZones(ctx: any): void {
    let inserted = 0;
    let updated = 0;

    for (const zone of ZONE_DEFS) {
      // zoneId is a plain u32 primary key authored in the content file, not an
      // autoInc column — it is the idempotency key, so it is set explicitly.
      const rowData = {
        zoneId: zone.zoneId,
        name: zone.name,
        minLevel: zone.minLevel,
        recommendedLevel: zone.recommendedLevel ?? zone.minLevel,
        maxLevel: zone.maxLevel,
        description: zone.flavor,
        tutorialZone: zone.tutorialZone,
        masteredMessage: zone.masteredMessage ?? undefined,
      };

      const existing = ctx.db.zone.zoneId.find(zone.zoneId);
      if (existing) {
        ctx.db.zone.zoneId.update(rowData);
        updated++;
      } else {
        ctx.db.zone.insert(rowData);
        inserted++;
      }
    }

    console.log(`[seedZones] ${inserted} inserted, ${updated} updated`);
  },
);

/**
 * seedZones — upserts all zones from content/zones.json into zone.
 * TODO: restrict to module owner identity before shipping to production.
 */
export const seedZones = db.reducer({}, (ctx) => {
  _requireOwner(ctx, 'seed_zones');
  _doSeedZones(ctx);
});

// ═══════════════════════════════════════════════════════════════════════════════
// PRIVATE REDUCER HELPERS
// ═══════════════════════════════════════════════════════════════════════════════

function activeCharacter(ctx: any) {
  const chars = [...ctx.db.character.by_account.filter(ctx.sender)];
  return chars.find((c: any) => c.alive) ?? null;
}

// Vertical slice: one hard-coded race. Real Race table comes later (see rules/stats.ts).
const RACE_BASE: StatBlock = computeRaceBase(0);

/**
 * The definitions of the passive cards a character holds, in slot order. A slot
 * whose card was sacrificed keeps its row, and is skipped here.
 */
function equippedPassives(ctx: any, characterId: bigint): any[] {
  return [...ctx.db.equippedCard.by_character.filter(characterId)]
    .filter((e: any) => e.slotType.tag === 'passive')
    .sort((a: any, b: any) => a.slotIndex - b.slotIndex)
    .map((e: any) => _definitionOf(ctx, e))
    .filter((defId) => defId !== undefined)
    .map((defId) => ctx.db.cardDefinition.cardDefId.find(defId))
    .filter((def) => def);
}

/** All sources (race base, equipped items, held wards) stacked additively. Never stored. */
function buildEffectiveStats(ctx: any, character: any): StatBlock {
  const slots = [
    ...ctx.db.equippedItem.by_character.filter(character.characterId),
  ];
  const items: { statModifiers: StatBlock }[] = [];
  for (const s of slots) {
    const inst = ctx.db.itemInstance.itemInstanceId.find(
      (s as any).itemInstanceId,
    );
    if (!inst) continue;
    const def = ctx.db.itemDefinition.itemDefId.find(inst.itemDefId);
    if (!def) continue;
    items.push(def);
  }
  return computeEffectiveStats(RACE_BASE, [
    ...items,
    ...wardSources(equippedPassives(ctx, character.characterId)),
  ]);
}

/** Whether two stat sums are the same in every field. */
function _sameStats(a: StatBlock, b: StatBlock): boolean {
  return (Object.keys(a) as (keyof StatBlock)[]).every((k) => a[k] === b[k]);
}

/** The character's equipped main_hand ItemDefinition, or null if bare-handed. */
function _findEquippedWeapon(ctx: any, characterId: bigint): any | null {
  const slots = [...ctx.db.equippedItem.by_character.filter(characterId)];
  const mainHand = slots.find((s: any) => s.slot.tag === 'main_hand');
  if (!mainHand) return null;
  const inst = ctx.db.itemInstance.itemInstanceId.find(
    (mainHand as any).itemInstanceId,
  );
  if (!inst) return null;
  return ctx.db.itemDefinition.itemDefId.find(inst.itemDefId) ?? null;
}

/**
 * Recompute a character's maxHp/maxMp before and after a gear or card change,
 * then scale currentHp/currentMp by the same ratio (never just clamp — gaining
 * maxHp should feel like a gain, not a wasted overflow).
 */
const _withProportionalResourceUpdate = realizes(
  SwTraceables.SW_003_GEAR_CHANGE_RESCALES_CURRENT_HP_MP_PROPORTIONALLY,
  function _withProportionalResourceUpdate(
    ctx: any,
    char: any,
    mutate: () => void,
  ): void {
    const before = buildEffectiveStats(ctx, char);
    mutate();
    const after = buildEffectiveStats(ctx, char);
    // Most card changes move no stat at all: an active card carries none, and
    // a sacrificed card is usually one this character never held. Writing the
    // row anyway would re-base both regen clocks against nothing and settle
    // the client's pending-MP note on a row that answers no cast.
    if (_sameStats(before, after)) return;
    const fresh = ctx.db.character.characterId.find(char.characterId);
    if (!fresh) return;

    const hpRatio = before.maxHp > 0 ? after.maxHp / before.maxHp : 1;
    const mpRatio = before.maxMp > 0 ? after.maxMp / before.maxMp : 1;
    const newHp = Math.max(
      1,
      Math.min(after.maxHp, Math.round(fresh.currentHp * hpRatio)),
    );
    const newMp = Math.max(
      0,
      Math.min(after.maxMp, Math.round(fresh.currentMp * mpRatio)),
    );

    ctx.db.character.characterId.update({
      ...fresh,
      currentHp: newHp,
      currentMp: newMp,
      // Both resources were just re-based against new maxima, so whatever
      // regen window was open accrued against numbers that no longer exist —
      // and gear is also what can change the rates themselves.
      lastHpRegenAt: ctx.timestamp,
      lastMpRegenAt: ctx.timestamp,
    });
  },
);

/**
 * Shared damage path for anything that hits a character: resolves the hit through
 * resolveHit() using the target's real effectiveStats for mitigation, then writes
 * currentHp (or triggers death). cardBaseShape/weapon fields only affect the
 * returned geometry, not the damage number, so safe defaults are fine here.
 */
const _resolveAndApplyDamage = realizes(
  ArchTraceables.ARCH_003_CLIENT_CONFIRMS_HIT_GEOMETRY_SERVER_RESOLVES_DAMAGE,
  function _resolveAndApplyDamage(
    ctx: any,
    target: any,
    params: {
      cardBasePower: number;
      cardSchool: 'physical' | 'magical';
      cardBaseShape: 'cone' | 'line' | 'arc' | 'circle';
      attackerStats: StatBlock;
      attackerLevel: number;
      /**
       * Default 1.0 both ways: this path serves attackers with no main-hand to
       * route through — enemy casts — where the old code defaulted the weapon's
       * school to the card's for the same reason. Enemies pass an empty stat
       * block, so it is the shape that matters rather than the number.
       */
      weaponPhysicalAffinity?: number;
      weaponMagicAffinity?: number;
      weaponWidth?: number;
      weaponRange?: number;
    },
  ): void {
    const defenderStats = buildEffectiveStats(ctx, target);
    const result = resolveHit({
      cardBasePower: params.cardBasePower,
      cardMergeLevel: 0,
      cardSchool: params.cardSchool,
      cardBaseShape: params.cardBaseShape,
      characterLevel: params.attackerLevel,
      weaponPhysicalAffinity: params.weaponPhysicalAffinity ?? 1,
      weaponMagicAffinity: params.weaponMagicAffinity ?? 1,
      weaponWidth: params.weaponWidth ?? 0.4,
      weaponRange: params.weaponRange ?? 150,
      attackerStats: params.attackerStats,
      defenderStats,
      randomRoll: ctx.random(),
    });

    const newHp = target.currentHp - result.damage;
    if (newHp <= 0) {
      _handleDeath(ctx, target);
    } else {
      // Taking damage is the start of the out-of-combat clock, and it re-bases
      // HP's accrual: regen is owed from this hit, never from the quiet time
      // before it. MP's clock is untouched — it keeps accruing through a
      // fight.
      ctx.db.character.characterId.update({
        ...target,
        currentHp: newHp,
        lastCombatAt: ctx.timestamp,
        lastHpRegenAt: ctx.timestamp,
      });
    }
  },
);

/**
 * Award XP to a character — bumps character.xp/level AND
 * accountProgress.totalXpAllLives (which never resets, even across deaths).
 * Shared by the public grantXp reducer and the kill-XP path in damageEnemy,
 * so there is exactly one place this logic lives.
 */
const _grantXp = realizes(
  ArchTraceables.ARCH_005_HP_MP_REFILL_ON_LEVEL_UP_IS_SERVER_SIDE_NOT_CLIENT,
  realizes(
    [
      SwTraceables.SW_019_GRANT_XP_RAISES_PER_LIFE_XP_AND_LIFETIME_XP_IN_ONE_CALL,
      SwTraceables.SW_020_A_LEVEL_INCREASE_REFILLS_HP_MP_AND_STAMPS_THE_LEVEL_UP_TIMESTAMP,
    ] as const,
    function _grantXp(ctx: any, char: any, amount: bigint): void {
      const newXp = char.xp + amount;
      const newLevel = computeCharacterLevel(newXp);
      const leveledUp = newLevel > char.level;

      // Leveling up refills HP/MP to the new max. This is done here (server-side,
      // persisted) rather than as a client-side illusion, since currentHp is
      // permadeath-sensitive and must stay authoritative — the client's level-up
      // flourish just reacts to lastLevelUpAt/currentHp changing, it doesn't set them.
      let currentHp = char.currentHp;
      let currentMp = char.currentMp;
      if (leveledUp) {
        const maxes = buildEffectiveStats(ctx, char);
        currentHp = maxes.maxHp;
        currentMp = maxes.maxMp;
      }

      ctx.db.character.characterId.update({
        ...char,
        xp: newXp,
        level: newLevel,
        currentHp,
        currentMp,
        lastLevelUpAt: leveledUp ? ctx.timestamp : char.lastLevelUpAt,
        // A refill to full re-bases both clocks: the window that was accruing
        // against the old deficit has been paid in one go, and leaving it open
        // would hand it out again after the next hit.
        lastHpRegenAt: leveledUp ? ctx.timestamp : char.lastHpRegenAt,
        lastMpRegenAt: leveledUp ? ctx.timestamp : char.lastMpRegenAt,
      });

      const progress = ctx.db.accountProgress.accountIdentity.find(
        char.accountIdentity,
      );
      if (progress) {
        ctx.db.accountProgress.accountIdentity.update({
          ...progress,
          totalXpAllLives: progress.totalXpAllLives + amount,
        });
      }
    },
  ),
);

/**
 * Add marks to a character — the per-life currency, earned from kills and
 * destroyed with the character that carried it. Reads the row back rather
 * than taking one as a parameter: the XP grant in the same kill path has
 * already rewritten the row, so the caller's copy is stale by the time this
 * runs and writing from it would undo the level it just granted.
 */
const _grantMarks = realizes(
  SwTraceables.SW_065_A_KILL_THAT_PAYS_XP_ALSO_PAYS_MARKS,
  function _grantMarks(ctx: any, characterId: bigint, amount: bigint): void {
    if (amount <= 0n) return;
    const row = ctx.db.character.characterId.find(characterId);
    if (!row) return;
    ctx.db.character.characterId.update({
      ...row,
      marks: row.marks + amount,
    });
  },
);

/** Zone-1 enemies are level 2 — see docs/BALANCE.md for the zone/level table. */
const ZONE_1_ENEMY_LEVEL = concerns(
  SysTraceables.SYS_011_XP_AND_DROP_ELIGIBILITY_SCALE_WITH_THE_ENEMYS_OWN_LEVEL,
  2,
);

/**
 * Every enemy this module inserts today is a plain trash mob. Nothing rolls a
 * rarity or promotes a boss yet — the spawn director and the boss cycle own
 * that — so both insert sites seed the baseline explicitly rather than letting
 * the two new columns drift apart.
 */
const SEEDED_ENEMY_RARITY = concerns(
  SysTraceables.SYS_012_ENEMY_DIFFICULTY_SCALES_WITH_RARITY_AS_WELL_AS_LEVEL,
  { tag: 'common' } as const,
);

function _seedZone1Enemies(ctx: any): void {
  const TILE = 48;
  const half = TILE / 2;
  const spawns = [
    { x: 10 * TILE + half, y: 8 * TILE + half },
    { x: 30 * TILE + half, y: 8 * TILE + half },
    { x: 50 * TILE + half, y: 8 * TILE + half },
  ];
  const stats = computeEnemyStats(
    CONFIG.enemies.baseHp,
    CONFIG.enemies.baseDamage,
    ZONE_1_ENEMY_LEVEL,
    SEEDED_ENEMY_RARITY.tag,
    CONFIG.enemies,
  );
  for (const pos of spawns) {
    ctx.db.enemy.insert({
      enemyId: 0n,
      zoneId: 1,
      level: ZONE_1_ENEMY_LEVEL,
      rarity: SEEDED_ENEMY_RARITY,
      isBoss: false,
      posX: pos.x,
      posY: pos.y,
      spawnX: pos.x,
      spawnY: pos.y,
      currentHp: stats.maxHp,
      maxHp: stats.maxHp,
      alive: true,
      damagePerHit: stats.damagePerHit,
      attackRangePx: ENEMY_CAST_RADIUS_PX,
      attackCooldownSeconds: 3.0,
      lastAttackAt: undefined,
      lastBasicAttackAt: undefined,
      aggroState: { tag: 'idle' },
      targetCharacterId: undefined,
      lastSeenTargetAt: undefined,
      castStartedAt: undefined,
      castDurationSeconds: 1.8,
      castShape: { tag: 'circle' },
      castDamage: stats.castDamage,
    });
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// REDUCERS — character lifecycle
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * The prologue plays once per account, before the first life starts — so the
 * flag lives here rather than in the browser, where a new device would replay
 * it. Idempotent: the client fires this on both finish and skip, and a resumed
 * account that somehow calls it twice is not an error.
 */
export const markPrologueSeen = realizes(
  ConTraceables.CON_036_THE_PROLOGUE_FLAG_IS_ACCOUNT_SCOPED_SERVER_HELD_AND_FLIPS_AT_MOST_ONCE,
  db.reducer({}, (ctx) => {
    const progress = ctx.db.accountProgress.accountIdentity.find(ctx.sender);
    if (!progress)
      throw new SenderError(
        'Account not initialised — reconnect to trigger onConnect',
      );
    if (progress.prologueSeen) return;
    ctx.db.accountProgress.accountIdentity.update({
      ...progress,
      prologueSeen: true,
    });
  }),
);

/**
 * The highest tutorial-hint id this module will record.
 *
 * The hint content is the client's (`client/src/tutorialHints.ts`); the server
 * deliberately does not know how many hints exist, because it would have to be
 * redeployed to add one. What it does enforce is a ceiling, so a public
 * reducer taking a `u32` cannot grow `unlockedMilestoneIds` without bound — at
 * worst the array holds this many entries.
 */
const MILESTONE_ID_MAX = 64;

/**
 * Record that this account has been shown a tutorial hint.
 *
 * Idempotent by id: the client calls this the moment it draws a hint, and a
 * duplicate call (a second trigger firing before the subscription catches up,
 * or a replayed connection) must not append twice.
 */
export const markMilestoneSeen = concerns(
  ConTraceables.CON_038_A_MILESTONE_ID_OUTSIDE_THE_SERVERS_CEILING_IS_REJECTED,
  realizes(
    SwTraceables.SW_061_MARK_MILESTONE_SEEN_RECORDS_AN_ID_ONCE_PER_ACCOUNT,
    db.reducer({ milestoneId: t.u32() }, (ctx, { milestoneId }) => {
      const progress = ctx.db.accountProgress.accountIdentity.find(ctx.sender);
      if (!progress)
        throw new SenderError(
          'Account not initialised — reconnect to trigger onConnect',
        );

      // Rejected rather than clamped: an id this module will not store is a
      // client that has outrun the server's ceiling, and silently dropping it
      // would re-show that hint on every single trigger forever.
      if (milestoneId < 1 || milestoneId > MILESTONE_ID_MAX)
        throw new SenderError(
          `Milestone id ${milestoneId} is outside 1..${MILESTONE_ID_MAX}`,
        );

      if (progress.unlockedMilestoneIds.includes(milestoneId)) return;

      ctx.db.accountProgress.accountIdentity.update({
        ...progress,
        unlockedMilestoneIds: [...progress.unlockedMilestoneIds, milestoneId],
      });
    }),
  ),
);

/** Hollow Vale — where an account that has not finished the tutorial belongs. */
const TUTORIAL_ZONE_ID = 1;

/** Where a graduated account belongs once that zone is authored and seeded. */
const GRADUATE_ZONE_ID = 2;

/**
 * What level a graduated account's next life starts at — deliberately below
 * the tutorial zone's ceiling, not at it.
 *
 * Starting at the ceiling composed two correct rules into a broken account: a
 * kill grants zero XP once the killer is at or above the zone's `maxLevel`, and
 * while zone 2 is unseeded the graduated branch below falls back to zone 1 — so
 * a graduate could never earn XP again. Two levels of headroom is what the
 * tutorial-skip promise asks for: past the floor, not comfortable
 * (GAME_DESIGN.md). The value is a stopgap that returns to 10 when zone 2
 * ships; what has to stay true either way is that the level is strictly below
 * the ceiling of whatever zone the account actually lands in, which is the
 * constraint the anchor on `startLife` below names.
 */
const GRADUATE_START_LEVEL = 8;

/**
 * Row carried by an index accessor, read off its `filter` result type.
 *
 * An accessor's row shape is only reachable through `filter`, so this is a
 * type-level read: nothing below ever calls it.
 */
type RowOfIndex<I> = I extends {
  filter(range: never): IteratorObject<infer R, undefined>;
}
  ? R
  : never;

/**
 * Point lookup on a column that a table-level unique `constraint` covers.
 *
 * The runtime decides whether an index accessor is unique from the table's
 * constraints, so `slug` really does expose `find`. The SDK's type reads
 * uniqueness from column metadata alone, so it calls the same accessor a
 * `RangedIndex`, which has no `find`. Declaring the column `unique()` would
 * emit a second index beside the explicit one, so the lookup goes through
 * this narrow instead.
 */
function findUnique<
  I extends { filter(range: never): IteratorObject<unknown, undefined> },
>(index: I, value: string): RowOfIndex<I> | null {
  return (index as unknown as { find(v: string): RowOfIndex<I> | null }).find(
    value,
  );
}

export const startLife = realizes(
  [
    SwTraceables.SW_053_STARTLIFE_COMPUTES_THE_START_ZONE_FROM_TUTORIAL_COMPLETION_NOT_CALLER_INPUT,
    SwTraceables.SW_056_EVERY_LIFE_STARTS_WITH_THE_STARTER_WEAPON_EQUIPPED,
    SwTraceables.SW_066_DEATH_DESTROYS_THE_MARKS_A_CHARACTER_CARRIED_AND_THE_NEXT_LIFE_STARTS_AT_ZERO,
    SwTraceables.SW_093_EVERY_LIFE_STARTS_WITH_THE_STARTER_CARD_EQUIPPED,
    ConTraceables.CON_035_A_GRADUATED_ACCOUNT_STARTS_BELOW_ITS_START_ZONES_MAX_LEVEL,
  ] as const,
  db.reducer({ spiritName: t.string() }, (ctx, { spiritName }) => {
    if (activeCharacter(ctx))
      throw new SenderError('Already has an active character');

    const progress = ctx.db.accountProgress.accountIdentity.find(ctx.sender);
    if (!progress)
      throw new SenderError(
        'Account not initialised — reconnect to trigger onConnect',
      );

    const existingSpirit = ctx.db.personalSpirit.accountIdentity.find(
      ctx.sender,
    );
    if (!existingSpirit) {
      ctx.db.personalSpirit.insert({
        accountIdentity: ctx.sender,
        name: spiritName,
        level: 1,
        bondXp: 0n,
      });
    }

    const startLevel = progress.tutorialCompleted ? GRADUATE_START_LEVEL : 1;
    // Which zone a life begins in is the server's decision, exactly as the
    // starting level above it is — a graduated account moves on from the
    // tutorial zone, a new one starts in it, and neither is the caller's to
    // choose. The routing itself is already final: the fallback is keyed on
    // whether the graduate zone is actually seeded, so it stops applying by
    // itself rather than needing this code changed again.
    // TODO: author zone 2's content — until it is seeded, a graduated account
    // restarts in the tutorial zone, which is why GRADUATE_START_LEVEL sits
    // below that zone's ceiling instead of at it.
    const graduatedZone = ctx.db.zone.zoneId.find(GRADUATE_ZONE_ID);
    const startZoneId =
      progress.tutorialCompleted && graduatedZone
        ? GRADUATE_ZONE_ID
        : TUTORIAL_ZONE_ID;
    ctx.db.character.insert({
      characterId: 0n,
      accountIdentity: ctx.sender,
      level: startLevel,
      xp: 0n,
      // A new life is poor by construction: the previous character's marks
      // died with it and nothing carries them across (see _handleDeath).
      marks: 0n,
      // And it carries as little: the rows the last life paid for went with the
      // marks that bought them.
      bagSlots: startingSlots(CONFIG.inventory),
      zoneId: startZoneId,
      posX: 480, // tile (10,8) — first enemy spawn area, grass
      posY: 432,
      currentHp: RACE_BASE.maxHp,
      currentMp: RACE_BASE.maxMp,
      alive: true,
      createdAt: ctx.timestamp,
      diedAt: undefined,
      lastLevelUpAt: undefined,
      lastCombatAt: undefined,
      lastHpRegenAt: ctx.timestamp,
      lastMpRegenAt: ctx.timestamp,
    });

    // Query back to get the autoInc ID the grants below hang off.
    const newChar = [...ctx.db.character.by_account.filter(ctx.sender)].find(
      (c: any) => c.alive,
    );

    // Every life, not only the first: an ItemInstance is character-owned, so a
    // life that follows a death inherits no gear at all, and a bare-handed
    // swing substitutes a weaponDamage of 0 for its card power and lands on
    // `resolveHit`'s one-damage floor. The starter weapon is what makes the
    // basic attack do real damage from the first swing.
    // The slot comes from the definition rather than being restated here, but
    // it has to be main_hand to be worth anything: that is the only slot a
    // weapon is read out of. content/equipment.test.ts pins it there, since
    // nothing here could tell a reslotted starter weapon from a missing one.
    // The item's own level gate is deliberately not consulted — this is a
    // server-side grant of starter gear, like the starter card below, not the
    // player's own equip call.
    const starterWeapon = findUnique(ctx.db.itemDefinition.slug, 'worn-dagger');
    if (newChar && starterWeapon?.slot) {
      const weaponSlot = starterWeapon.slot;
      const charId = (newChar as any).characterId;
      ctx.db.itemInstance.insert({
        itemInstanceId: 0n,
        ownerCharacterId: charId,
        itemDefId: starterWeapon.itemDefId,
        quantity: 1,
      });
      const newItem = [...ctx.db.itemInstance.by_character.filter(charId)].find(
        (i: any) => i.itemDefId === starterWeapon.itemDefId,
      );
      if (newItem) {
        // Through the same rescale `equipItem` uses, so a starter weapon that
        // ever carries maxHp/maxMp does not spawn the life under full health.
        _withProportionalResourceUpdate(ctx, newChar, () => {
          ctx.db.equippedItem.insert({
            equippedItemId: 0n,
            characterId: charId,
            itemInstanceId: (newItem as any).itemInstanceId,
            slot: weaponSlot,
            slotOrdinal: 0,
          });
        });
      }
    }

    // Every life as well: death destroys every card that is not attuned. A copy
    // that survived is equipped again rather than joined by a second one.
    const starterCard = findUnique(ctx.db.cardDefinition.slug, 'ember-strike');
    if (newChar && starterCard) {
      const ownedStarter = () =>
        [...ctx.db.cardInstance.by_owner.filter(ctx.sender)].find(
          (ci) => ci.cardDefId === starterCard.cardDefId,
        );
      if (!ownedStarter()) {
        ctx.db.cardInstance.insert({
          cardInstanceId: 0n,
          ownerIdentity: ctx.sender,
          cardDefId: starterCard.cardDefId,
          mergeLevel: 0,
          attuned: false,
        });
      }
      // Read back and guarded, the way the starter weapon above is: this is
      // the reducer that opens a life, and a grant that somehow did not land
      // must leave the player with no card rather than no life at all.
      const starter = ownedStarter();
      if (starter)
        ctx.db.equippedCard.insert({
          equippedCardId: 0n,
          characterId: newChar.characterId,
          cardInstanceId: starter.cardInstanceId,
          slotType: { tag: 'active' },
          slotIndex: 0,
        });
    }
  }),
);

export const move = db.reducer({ x: t.f32(), y: t.f32() }, (ctx, { x, y }) => {
  const char = activeCharacter(ctx);
  if (!char) throw new SenderError('No active character');
  ctx.db.character.characterId.update({ ...char, posX: x, posY: y });
});

// Takes the character to raise, because the owner has none of its own: the
// identity that publishes a database never plays on it, so a hook that read
// `activeCharacter` would have nothing to act on.
export const grantXp = db.reducer(
  { characterId: t.u64(), amount: t.u64() },
  (ctx, { characterId, amount }) => {
    _requireOwner(ctx, 'grant_xp');
    const char = ctx.db.character.characterId.find(characterId);
    if (!char) return;
    _grantXp(ctx, char, amount);
  },
);

export const applyDamage = realizes(
  SwTraceables.SW_094_APPLY_DAMAGE_ONLY_DAMAGES_THE_CALLERS_OWN_CHARACTER,
  db.reducer(
    { targetCharacterId: t.u64(), rawDamage: t.i32(), school: TSchool },
    (ctx, { targetCharacterId, rawDamage, school }) => {
      const char = ctx.db.character.characterId.find(targetCharacterId);
      if (!char || !char.alive) return;
      // The `character` table is public, so every id is readable by everyone,
      // and death here is final: it destroys the gear and the cards that were
      // not attuned. Only the caller's own character may be the target.
      const caller = activeCharacter(ctx);
      if (!caller || caller.characterId !== char.characterId)
        throw new SenderError('apply_damage only damages your own character');

      // No attacker character behind rawDamage (e.g. a scripted/world source),
      // so it gets no level scaling or attack-stat bonus — it's still run
      // through the target's real effectiveStats so gear
      // (physicalDef/evasion/etc.) mitigates it.
      _resolveAndApplyDamage(ctx, char, {
        cardBasePower: rawDamage,
        cardSchool: school.tag as 'physical' | 'magical',
        cardBaseShape: 'circle',
        attackerStats: EMPTY_STAT_BLOCK,
        attackerLevel: 0,
      });
    },
  ),
);

// ─── Internal: permadeath handler ─────────────────────────────────────────────

const _handleDeath = concerns(
  SysTraceables.SYS_006_DEATH_DESTROYS_GEAR_AND_UN_ATTUNED_CARDS_KEEPS_ONLY_WHAT_WAS_ATTUNED,
  realizes(
    [
      SwTraceables.SW_026_DEATH_ALWAYS_DESTROYS_GEAR_AND_A_SPIRITLESS_ACCOUNT_LOSES_EVERY_CARD,
      SwTraceables.SW_066_DEATH_DESTROYS_THE_MARKS_A_CHARACTER_CARRIED_AND_THE_NEXT_LIFE_STARTS_AT_ZERO,
      ConTraceables.CON_033_TUTORIAL_COMPLETION_STAMPS_ON_DEATH_ONCE_THE_CHARACTERS_ZONE_APPROPRIATE_MAX_LEVEL_WAS_REACHED,
    ] as const,
    function _handleDeath(ctx: any, char: any): void {
      ctx.db.character.characterId.update({
        ...char,
        alive: false,
        currentHp: 0,
        // Money is the body's, so it dies here with everything else the body
        // was carrying. The dead row keeps no balance: what was lost is what
        // the living row no longer has, and the next life starts at zero.
        marks: 0n,
        diedAt: ctx.timestamp,
      });

      const hand = [
        ...ctx.db.equippedCard.by_character.filter(char.characterId),
      ];
      for (const slot of hand) {
        ctx.db.equippedCard.equippedCardId.delete(slot.equippedCardId);
      }

      // The cooldown ledger dies with the character that earned it. Nothing
      // else deletes these rows and a character id is never reused, so leaving
      // them would grow the table by a row per card per dead life, forever.
      for (const cd of [
        ...ctx.db.cardCooldown.by_character.filter(char.characterId),
      ]) {
        ctx.db.cardCooldown.cardCooldownId.delete(cd.cardCooldownId);
      }

      // "Gear is your body" — no exceptions. Equipped items and the underlying
      // ItemInstances (character-owned, unlike account-owned CardInstances) are
      // destroyed outright, not retained like attuned cards.
      const gear = [
        ...ctx.db.equippedItem.by_character.filter(char.characterId),
      ];
      for (const g of gear) {
        ctx.db.equippedItem.equippedItemId.delete(g.equippedItemId);
      }
      const items = [
        ...ctx.db.itemInstance.by_character.filter(char.characterId),
      ];
      for (const it of items) {
        ctx.db.itemInstance.itemInstanceId.delete(it.itemInstanceId);
      }

      const spirit = ctx.db.personalSpirit.accountIdentity.find(
        char.accountIdentity,
      );
      if (!spirit) {
        const allCards = [
          ...ctx.db.cardInstance.by_owner.filter(char.accountIdentity),
        ];
        for (const ci of allCards) {
          ctx.db.cardInstance.cardInstanceId.delete(ci.cardInstanceId);
        }
        return;
      }

      const slots = computeAttunementSlots(spirit.level);
      const cards: CardForRetention[] = [
        ...ctx.db.cardInstance.by_owner.filter(char.accountIdentity),
      ].map((ci: any) => {
        const def = ctx.db.cardDefinition.cardDefId.find(ci.cardDefId);
        return {
          cardInstanceId: ci.cardInstanceId,
          rarity: (def?.rarity.tag ?? 'common') as any,
          attuned: ci.attuned,
        };
      });

      const { lost } = computeRetention(cards, slots);
      for (const id of lost) {
        ctx.db.cardInstance.cardInstanceId.delete(id);
      }

      // Graduating the account is the tutorial zone's call, at whatever level
      // that zone is authored to end at — not a literal repeated here. A death
      // in any other zone, at any level, leaves the flag alone; the flip stays
      // death-gated and still happens at most once, since it is guarded on the
      // flag being false.
      const progress = ctx.db.accountProgress.accountIdentity.find(
        char.accountIdentity,
      );
      const deathZone = ctx.db.zone.zoneId.find(char.zoneId);
      if (
        progress &&
        deathZone?.tutorialZone &&
        char.level >= deathZone.maxLevel &&
        !progress.tutorialCompleted
      ) {
        ctx.db.accountProgress.accountIdentity.update({
          ...progress,
          tutorialCompleted: true,
        });
      }
    },
  ),
);

// ═══════════════════════════════════════════════════════════════════════════════
// REDUCERS — spirit
// ═══════════════════════════════════════════════════════════════════════════════

export const sacrificeCard = realizes(
  SwTraceables.SW_029_SACRIFICING_A_CARD_PERMANENTLY_REMOVES_IT_FROM_THE_COLLECTION,
  db.reducer({ cardInstanceId: t.u64() }, (ctx, { cardInstanceId }) => {
    const card = ctx.db.cardInstance.cardInstanceId.find(cardInstanceId);
    if (!card || !card.ownerIdentity.equals(ctx.sender))
      throw new SenderError('Card not found or not owned');

    const def = ctx.db.cardDefinition.cardDefId.find(card.cardDefId);
    if (!def) throw new SenderError('Card definition missing');

    const spirit = ctx.db.personalSpirit.accountIdentity.find(ctx.sender);
    if (!spirit) throw new SenderError('No spirit bonded');

    const destroy = () =>
      ctx.db.cardInstance.cardInstanceId.delete(cardInstanceId);
    // The card may be a ward this character is holding.
    const char = activeCharacter(ctx);
    if (char) _withProportionalResourceUpdate(ctx, char, destroy);
    else destroy();

    const xpGain =
      SACRIFICE_XP[def.rarity.tag as keyof typeof SACRIFICE_XP] ??
      SACRIFICE_XP.common;
    const newBondXp = spirit.bondXp + xpGain;
    const newLevel = computeSpiritLevel(newBondXp);
    ctx.db.personalSpirit.accountIdentity.update({
      ...spirit,
      bondXp: newBondXp,
      level: newLevel,
    });
  }),
);

export const toggleAttune = concerns(
  SysTraceables.SYS_010_SPIRIT_LEVEL_CAPS_THE_CARD_RARITY_A_PLAYER_CAN_HOLD_AT_ALL,
  realizes(
    [
      SwTraceables.SW_025_ATTUNING_PAST_A_RARITY_SLOT_BUDGET_IS_REJECTED_UN_ATTUNING_NEVER_IS,
      SwTraceables.SW_034_EQUIPPING_OR_ATTUNING_ABOVE_THE_CEILING_IS_REJECTED_NAMING_THE_CEILING,
    ] as const,
    db.reducer({ cardInstanceId: t.u64() }, (ctx, { cardInstanceId }) => {
      const card = ctx.db.cardInstance.cardInstanceId.find(cardInstanceId);
      if (!card || !card.ownerIdentity.equals(ctx.sender))
        throw new SenderError('Card not found or not owned');

      const def = ctx.db.cardDefinition.cardDefId.find(card.cardDefId);
      if (!def) throw new SenderError('Card definition missing');

      const spirit = ctx.db.personalSpirit.accountIdentity.find(ctx.sender);
      if (!spirit) throw new SenderError('No spirit bonded');

      if (!card.attuned) {
        // The ceiling gate comes first: you cannot protect what you cannot hold.
        // Un-attuning skips it entirely — letting a card go is never blocked.
        if (!canSpiritHandle(spirit.level, def.rarity.tag)) {
          throw new SenderError(
            rarityCeilingError(spirit.level, def.rarity.tag),
          );
        }

        const slots = computeAttunementSlots(spirit.level);
        const rarityTag = def.rarity.tag as keyof typeof slots;
        const slotMax = slots[rarityTag];
        const allOwned = [...ctx.db.cardInstance.by_owner.filter(ctx.sender)];
        const usedSlots = allOwned.filter((ci: any) => {
          if (!ci.attuned || ci.cardInstanceId === cardInstanceId) return false;
          const d = ctx.db.cardDefinition.cardDefId.find(ci.cardDefId);
          return d?.rarity.tag === rarityTag;
        }).length;

        if (usedSlots >= slotMax)
          throw new SenderError(
            `No ${rarityTag} attunement slots remaining (spirit level ${spirit.level})`,
          );
      }

      ctx.db.cardInstance.cardInstanceId.update({
        ...card,
        attuned: !card.attuned,
      });
    }),
  ),
);

// ═══════════════════════════════════════════════════════════════════════════════
// REDUCERS — hand management
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * The card definition behind an `equipped_card` row, or `undefined` when the
 * instance it points at is gone — a slot whose card was sacrificed keeps its
 * row, so the lookup has to survive that rather than assume it resolves.
 */
function _definitionOf(ctx: any, equipped: any): number | undefined {
  const instance = ctx.db.cardInstance.cardInstanceId.find(
    equipped.cardInstanceId,
  );
  return instance ? (instance.cardDefId as number) : undefined;
}

export const equipCard = concerns(
  [
    SysTraceables.SYS_007_THE_HAND_IS_A_SPIRIT_LEVEL_GATED_CARD_LOADOUT,
    SysTraceables.SYS_010_SPIRIT_LEVEL_CAPS_THE_CARD_RARITY_A_PLAYER_CAN_HOLD_AT_ALL,
  ] as const,
  realizes(
    [
      SwTraceables.SW_028_EQUIP_CARD_ENFORCES_LEVEL_GATE_AND_HAND_SLOT_CAP_REPLACING_ONLY_THE_EXACT_SLOT,
      SwTraceables.SW_034_EQUIPPING_OR_ATTUNING_ABOVE_THE_CEILING_IS_REJECTED_NAMING_THE_CEILING,
    ] as const,
    db.reducer(
      { cardInstanceId: t.u64(), slotType: TCardType, slotIndex: t.u32() },
      (ctx, { cardInstanceId, slotType, slotIndex }) => {
        const char = activeCharacter(ctx);
        if (!char) throw new SenderError('No active character');

        const card = ctx.db.cardInstance.cardInstanceId.find(cardInstanceId);
        if (!card || !card.ownerIdentity.equals(ctx.sender))
          throw new SenderError('Card not found or not owned');

        const def = ctx.db.cardDefinition.cardDefId.find(card.cardDefId);
        if (!def) throw new SenderError('Card definition missing');

        if (def.minCharacterLevel > char.level)
          throw new SenderError(
            `Requires character level ${def.minCharacterLevel} (you are ${char.level})`,
          );

        const spirit = ctx.db.personalSpirit.accountIdentity.find(ctx.sender);
        if (!spirit) throw new SenderError('No spirit bonded');

        // What the spirit can HANDLE at all, checked before the slot budget —
        // a rarity it cannot hold is not a "hand is full" problem.
        if (!canSpiritHandle(spirit.level, def.rarity.tag)) {
          throw new SenderError(
            rarityCeilingError(spirit.level, def.rarity.tag),
          );
        }

        const handSlots = computeHandSlots(spirit.level);
        const hand = [
          ...ctx.db.equippedCard.by_character.filter(char.characterId),
        ];
        const tag = slotType.tag as 'active' | 'passive';
        const count = hand.filter((e: any) => e.slotType.tag === tag).length;
        const cap = tag === 'active' ? handSlots.active : handSlots.passive;

        if (def.cardType.tag !== tag)
          throw new SenderError(
            `${def.name} is ${def.cardType.tag} and does not fit in ${tag} slots`,
          );

        const existingInSlot = hand.find(
          (e: any) => e.slotType.tag === tag && e.slotIndex === slotIndex,
        );
        if (!existingInSlot && count >= cap)
          throw new SenderError(
            `${tag} hand is full (${count}/${cap} — spirit level ${spirit.level})`,
          );

        // A card is never in the hand twice — neither the same physical card in
        // two slots, nor two copies of the one card. Both are rejected by the
        // same check, because the cooldown is the definition's: a second copy
        // would otherwise share one cooldown row with the first while the
        // client drew it its own ready timer. Checked against every slot but
        // the one being replaced, so re-equipping a card where it already sits
        // stays an ordinary no-op replacement rather than a rejection.
        const elsewhereInHand = hand.find(
          (e: any) =>
            e.equippedCardId !== existingInSlot?.equippedCardId &&
            _definitionOf(ctx, e) === card.cardDefId,
        );
        if (elsewhereInHand)
          throw new SenderError(
            `${def.name} is already equipped in ${elsewhereInHand.slotType.tag} slot ${elsewhereInHand.slotIndex}`,
          );

        _withProportionalResourceUpdate(ctx, char, () => {
          if (existingInSlot) {
            ctx.db.equippedCard.equippedCardId.delete(
              existingInSlot.equippedCardId,
            );
          }

          ctx.db.equippedCard.insert({
            equippedCardId: 0n,
            characterId: char.characterId,
            cardInstanceId,
            slotType,
            slotIndex,
          });
        });
      },
    ),
  ),
);

export const unequipCard = db.reducer(
  { equippedCardId: t.u64() },
  (ctx, { equippedCardId }) => {
    const char = activeCharacter(ctx);
    if (!char) throw new SenderError('No active character');

    const slot = ctx.db.equippedCard.equippedCardId.find(equippedCardId);
    if (!slot || slot.characterId !== char.characterId)
      throw new SenderError('Equipped card not found on this character');

    _withProportionalResourceUpdate(ctx, char, () => {
      ctx.db.equippedCard.equippedCardId.delete(equippedCardId);
    });
  },
);

// ═══════════════════════════════════════════════════════════════════════════════
// REDUCERS — equipment
// ═══════════════════════════════════════════════════════════════════════════════

export const equipItem = concerns(
  SysTraceables.SYS_001_EQUIP_GEAR_TO_CHANGE_COMBAT_STATS,
  realizes(
    [
      SwTraceables.SW_001_EQUIP_REQUIRES_OWNERSHIP_AND_MATCHING_SLOT,
      SwTraceables.SW_002_EQUIP_AUTO_REPLACES_SAME_SLOT_ORDINAL_OCCUPANT,
      SwTraceables.SW_055_EQUIP_ENFORCES_THE_ITEMS_MIN_LEVEL,
    ] as const,
    db.reducer(
      { itemInstanceId: t.u64(), slot: TEquipSlot, slotOrdinal: t.u32() },
      (ctx, { itemInstanceId, slot, slotOrdinal }) => {
        const char = activeCharacter(ctx);
        if (!char) throw new SenderError('No active character');

        const inst = ctx.db.itemInstance.itemInstanceId.find(itemInstanceId);
        if (!inst || inst.ownerCharacterId !== char.characterId)
          throw new SenderError('Item not found or not owned');

        const def = ctx.db.itemDefinition.itemDefId.find(inst.itemDefId);
        if (!def || !def.slot) throw new SenderError('Item is not equippable');
        if (def.slot.tag !== slot.tag)
          throw new SenderError(
            `Item belongs in ${def.slot.tag}, not ${slot.tag}`,
          );

        // Drops are gated on the ENEMY's level, and a low-level character can
        // loot a high-band corpse — so minLevel has to be enforced here, as
        // equipCard already does for cards.
        if (def.minLevel > char.level)
          throw new SenderError(
            `Requires character level ${def.minLevel} (you are ${char.level})`,
          );

        _withProportionalResourceUpdate(ctx, char, () => {
          const existing = [
            ...ctx.db.equippedItem.by_character.filter(char.characterId),
          ].find(
            (s: any) =>
              s.slot.tag === slot.tag && s.slotOrdinal === slotOrdinal,
          );
          if (existing) {
            ctx.db.equippedItem.equippedItemId.delete(existing.equippedItemId);
          }

          ctx.db.equippedItem.insert({
            equippedItemId: 0n,
            characterId: char.characterId,
            itemInstanceId,
            slot,
            slotOrdinal,
          });
        });
      },
    ),
  ),
);

export const unequipItem = db.reducer(
  { equippedItemId: t.u64() },
  (ctx, { equippedItemId }) => {
    const char = activeCharacter(ctx);
    if (!char) throw new SenderError('No active character');

    const slot = ctx.db.equippedItem.equippedItemId.find(equippedItemId);
    if (!slot || slot.characterId !== char.characterId)
      throw new SenderError('Equipped item not found on this character');

    // Deliberately not gated on bag capacity, unlike pickupItem: nothing in the
    // game can discard an item — permadeath is the only thing that deletes an
    // instance — so refusing this would leave a full-bagged character unable to
    // change gear until they died. The bag reads over capacity until they
    // equip something again.
    _withProportionalResourceUpdate(ctx, char, () => {
      ctx.db.equippedItem.equippedItemId.delete(equippedItemId);
    });
  },
);

/**
 * How many of this character's item instances are in the bag rather than on the
 * body. Equipping moves nothing between tables, so worn gear is still an
 * `item_instance` row — it just does not occupy a slot, or a full set of armour
 * would fill a starting bag on its own.
 */
function _carriedItemCount(ctx: any, characterId: bigint): number {
  const worn = new Set<bigint>(
    [...ctx.db.equippedItem.by_character.filter(characterId)].map(
      (s: any) => s.itemInstanceId,
    ),
  );
  let carried = 0;
  for (const inst of ctx.db.itemInstance.by_character.filter(characterId))
    if (!worn.has((inst as any).itemInstanceId)) carried++;
  return carried;
}

/**
 * expandBag — buy one more row of bag slots with marks.
 *
 * The decision is `decideExpand`'s, which the inventory panel also asks before
 * it greys its button out, so a disabled button and a refused call agree on
 * why. Both the deduction and the widening happen in the one row write: a
 * crash between them would otherwise sell a row and keep the money, or the
 * reverse.
 */
export const expandBag = realizes(
  SwTraceables.SW_068_A_BAG_ROW_COSTS_MARKS_AND_THE_PRICE_CLIMBS_WITH_EACH_ROW_BOUGHT,
  db.reducer({}, (ctx) => {
    const char = activeCharacter(ctx);
    if (!char) throw new SenderError('No active character');

    const decision = decideExpand(char.bagSlots, char.marks, CONFIG.inventory);
    if (decision.kind === 'atMax')
      throw new SenderError('Bag is already at its maximum size');
    if (decision.kind === 'tooPoor')
      throw new SenderError(
        `Not enough marks — a row costs ${decision.cost}, you have ${char.marks}`,
      );

    ctx.db.character.characterId.update({
      ...char,
      marks: char.marks - BigInt(decision.cost),
      bagSlots: decision.slots,
    });
  }),
);

// ═══════════════════════════════════════════════════════════════════════════════
// REDUCERS — enemy combat
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * spawnEnemy — insert one enemy at a given world position.
 * Useful for testing; seeding is handled by init().
 */
/** The widest value the `enemy` row's HP and damage columns can hold. */
const ENEMY_COLUMN_MAX = 2147483647;

export const spawnEnemy = db.reducer(
  { zoneId: t.u32(), x: t.f32(), y: t.f32(), level: t.u32() },
  (ctx, { zoneId, x, y, level }) => {
    _requireOwner(ctx, 'spawn_enemy');
    // `spawn_enemy` is public, so `level` comes from the caller and nothing
    // else bounds it. Two things go wrong without a check here: at 1000 it
    // writes a 50,000 HP, 4,000-damage enemy into a permadeath game where every
    // spawn used to be a flat 100/8/15, and `level` is a u32 while maxHp,
    // damagePerHit and castDamage are i32 columns, so a large enough level
    // overflows the row it is stored in. The zone's authored `maxLevel` is the
    // ceiling for the first; the second follows from it.
    const zone = ctx.db.zone.zoneId.find(zoneId);
    if (!zone) throw new SenderError(`No zone ${zoneId}`);
    const enemyLevel = level > 0 ? level : ZONE_1_ENEMY_LEVEL;
    if (enemyLevel > zone.maxLevel)
      throw new SenderError(
        `Level ${enemyLevel} is above ${zone.name}'s maximum of ${zone.maxLevel}`,
      );
    const stats = computeEnemyStats(
      CONFIG.enemies.baseHp,
      CONFIG.enemies.baseDamage,
      enemyLevel,
      SEEDED_ENEMY_RARITY.tag,
      CONFIG.enemies,
    );
    if (
      stats.maxHp > ENEMY_COLUMN_MAX ||
      stats.damagePerHit > ENEMY_COLUMN_MAX ||
      stats.castDamage > ENEMY_COLUMN_MAX
    )
      throw new SenderError(
        `Level ${enemyLevel} does not fit the enemy row's columns`,
      );
    ctx.db.enemy.insert({
      enemyId: 0n,
      zoneId,
      level: enemyLevel,
      rarity: SEEDED_ENEMY_RARITY,
      isBoss: false,
      posX: x,
      posY: y,
      spawnX: x,
      spawnY: y,
      currentHp: stats.maxHp,
      maxHp: stats.maxHp,
      alive: true,
      damagePerHit: stats.damagePerHit,
      attackRangePx: ENEMY_CAST_RADIUS_PX,
      attackCooldownSeconds: 3.0,
      lastAttackAt: undefined,
      lastBasicAttackAt: undefined,
      aggroState: { tag: 'idle' },
      targetCharacterId: undefined,
      lastSeenTargetAt: undefined,
      castStartedAt: undefined,
      castDurationSeconds: 1.8,
      castShape: { tag: 'circle' },
      castDamage: stats.castDamage,
      forcedTargetCharacterId: undefined,
      forcedTargetUntil: undefined,
    });
  },
);

/** The hand-slot argument that means "no card — swing the equipped weapon". */
const BARE_SWING_SLOT = -1;

/** Which reducer is asking to cast: `damageEnemy` or `healCharacters`. */
type CastDoor = 'damage' | 'heal';

/**
 * Walk the caller's own hand to the card definition behind an active slot:
 * equipped_card row → card_instance → card_definition. Every miss — an index
 * above the account spirit's active cap, an empty slot, an instance
 * sacrificeCard deleted without clearing the row, a definition gone behind it —
 * is a rejection, never a fall-back to the bare swing or another slot.
 */
function _castCard(ctx: any, char: any, handSlot: number) {
  const spirit = ctx.db.personalSpirit.accountIdentity.find(ctx.sender);
  if (!spirit) throw new SenderError('No spirit bonded');
  if (handSlot < 0 || handSlot >= computeHandSlots(spirit.level).active)
    throw new SenderError(`Hand slot ${handSlot} is outside the active hand`);

  const row = [
    ...ctx.db.equippedCard.by_character.filter(char.characterId),
  ].find((e: any) => e.slotType.tag === 'active' && e.slotIndex === handSlot);
  const card =
    row && ctx.db.cardInstance.cardInstanceId.find(row.cardInstanceId);
  const def = card && ctx.db.cardDefinition.cardDefId.find(card.cardDefId);
  if (!def) throw new SenderError(`Nothing equipped in hand slot ${handSlot}`);
  return def;
}

/**
 * Reject a cast the card is still cooling from, and stamp the one that gets
 * through. The two belong together: a gate that only read would let a client
 * spam the whole cooldown away, and a stamp without the read is what the
 * client already does.
 *
 * Rejection is a `SenderError` rather than a quiet return, for the same reason
 * a cast from an empty hand slot is rejected rather than ignored: a cast
 * arriving early is a desynchronised client, and swallowing it would hide that
 * from both sides.
 */
function _gateCardCooldown(ctx: any, characterId: bigint, def: any): void {
  const row = [...ctx.db.cardCooldown.by_character.filter(characterId)].find(
    (r: any) => r.cardDefId === def.cardDefId,
  );

  const decision = decideCastCooldown(
    row?.lastCastAt?.microsSinceUnixEpoch,
    // The column is `baseCooldown`; `cooldownSeconds` is what cards.json calls
    // it, and seeding maps one to the other.
    def.baseCooldown,
    ctx.timestamp.microsSinceUnixEpoch,
  );
  if (decision.kind === 'cooling')
    throw new SenderError(
      `${def.name} is still cooling for ${decision.remainingSeconds}s`,
    );

  if (row)
    ctx.db.cardCooldown.cardCooldownId.update({
      ...row,
      lastCastAt: ctx.timestamp,
    });
  else
    ctx.db.cardCooldown.insert({
      cardCooldownId: 0n,
      characterId,
      cardDefId: def.cardDefId,
      lastCastAt: ctx.timestamp,
    });
}

/**
 * The half of a cast every door shares: walk the caller's own hand to the card
 * behind the slot, refuse a card that belongs to the other door, gate it
 * against its cooldown, and charge its MP once for the whole cast.
 *
 * `door` is which reducer is asking. `damage_enemy` resolves damage and
 * attention against enemies; `heal_characters` resolves healing against
 * characters. Neither may quietly take the other's card, and the refusal lands
 * ahead of the cooldown stamp and the MP charge, so a refused cast changes
 * nothing.
 *
 * Returns the derived definition, or `null` for a bare weapon swing, which
 * carries no card and so only the damage door can reach.
 */
function _beginCast(ctx: any, char: any, handSlot: number, door: CastDoor) {
  const def =
    handSlot === BARE_SWING_SLOT ? null : _castCard(ctx, char, handSlot);

  const effectKind = def?.effectKind?.tag ?? 'damage';
  if (door === 'heal') {
    if (!def) throw new SenderError('A bare swing has no card to heal with');
    if (effectKind !== 'heal')
      throw new SenderError(
        `${def.name} does not heal and cannot be cast through heal_characters`,
      );
  } else if (effectKind === 'heal') {
    throw new SenderError(
      `${def.name} heals and cannot be cast through damage_enemy`,
    );
  }

  // Ahead of the MP check: a cast the cooldown refuses must not be
  // charged for, and an early re-cast is the more common desync of the
  // two, so it gets the more specific error.
  if (def) _gateCardCooldown(ctx, char.characterId, def);

  // Charged before any target is touched, so an unpayable cast changes
  // nothing. Restamping lastMpRegenAt is part of spending: a character
  // idle at full MP carries an hour-old stamp, and without the restamp
  // the next tick would pay that whole window back as a refund.
  if (def && def.mpCost > 0) {
    if (char.currentMp < def.mpCost)
      throw new SenderError(
        `Not enough MP: ${def.name} costs ${def.mpCost}, have ${char.currentMp}`,
      );
    ctx.db.character.characterId.update({
      ...char,
      currentMp: char.currentMp - def.mpCost,
      lastMpRegenAt: ctx.timestamp,
    });
  }

  return def;
}

/**
 * damageEnemy — resolve one player-initiated cast against the enemies it hit.
 * Client confirms the geometric connection locally (aim + weapon shape vs target
 * position) and tells the server which of its own hand slots it cast from and
 * which enemies it connected with; the server derives the card from the
 * caller's equipped_card row and is the sole authority on how much damage that
 * becomes and what it costs. Slot -1 is a bare weapon swing (no card, no MP).
 * No argument can name a card definition.
 *
 * One call is one cast, so the MP check, the single deduction and every hit
 * share a transaction: a SenderError anywhere rolls the whole cast back.
 */
export const damageEnemy = realizes(
  ArchTraceables.ARCH_003_CLIENT_CONFIRMS_HIT_GEOMETRY_SERVER_RESOLVES_DAMAGE,
  concerns(
    ConTraceables.CON_039_A_CAST_FROM_AN_UNEQUIPPED_HAND_SLOT_IS_REJECTED_NOT_IGNORED,
    realizes(
      [
        SwTraceables.SW_008_BARE_WEAPON_SWING_SUBSTITUTES_WEAPON_STATS_FOR_A_CARD,
        SwTraceables.SW_062_DAMAGE_ENEMY_IDENTIFIES_THE_CARD_BY_THE_CALLERS_OWN_HAND_SLOT,
        SwTraceables.SW_074_THE_EFFECTKIND_DISCRIMINATOR_DECIDES_WHAT_A_CAST_DOES_AND_ABSENT_MEANS_DAMAGE,
        ConTraceables.CON_040_A_CAST_THE_CALLER_CANNOT_PAY_FOR_IS_REJECTED_WHOLE_AND_ITS_MP_IS_DEDUCTED_WITH_ITS_DAMAGE,
      ] as const,
      db.reducer(
        { handSlot: t.i32(), enemyIds: t.array(t.u64()) },
        (ctx, { handSlot, enemyIds }) => {
          const char = activeCharacter(ctx);
          if (!char) throw new SenderError('No active character');

          // Resolved before the enemy lookup: a cast from an empty slot is a
          // desynchronised client, and must not hide behind the quiet return a
          // dead or absent enemy gets. So is a heal card arriving at this door.
          const def = _beginCast(ctx, char, handSlot, 'damage');

          // A list naming one enemy many times would buy several hits for one
          // cost, so each enemy is resolved once.
          for (const enemyId of new Set(enemyIds))
            _resolveCastHit(ctx, char.characterId, def, enemyId);
        },
      ),
    ),
  ),
);

/**
 * One enemy's share of a cast: zone check, combat stamp, then either the taunt
 * write or the damage and the kill rewards. Re-reads the caller's row each time because the cast's own MP
 * deduction, and a level-up from an earlier kill in the same cast, have already
 * rewritten it. A dead or absent enemy is a quiet skip — the ordinary race
 * between a hit and a respawn — but the cast has still been paid for.
 */
function _resolveCastHit(
  ctx: any,
  characterId: bigint,
  def: any,
  enemyId: bigint,
): void {
  const char = ctx.db.character.characterId.find(characterId);
  if (!char) return;
  const e = ctx.db.enemy.enemyId.find(enemyId);
  if (!e || !e.alive) return;
  if (e.zoneId !== char.zoneId) throw new SenderError('Enemy not in same zone');

  // Dealing damage is combat, not just taking it — otherwise a ranged
  // character outside an enemy's aggro range regenerates at full rate
  // while killing it. A taunt stamps it too: provoking an enemy is not
  // standing around, and the branch below returns on the stamped row.
  // Only the combat clock moves: HP's accrual window
  // is pushed out by the gate reading this stamp, so re-basing
  // lastHpRegenAt here would double-count. The stamped row replaces the
  // local one, because _grantXp below writes from what it is handed.
  const attacker = { ...char, lastCombatAt: ctx.timestamp };
  ctx.db.character.characterId.update(attacker);

  // A taunt spends the cast on attention rather than damage: it runs combat
  // initialisation if the enemy is still idle, writes the caster's standing
  // in this enemy's ledger at parity with whoever leads it, stamps a forced
  // target onto the enemy, and stops — before the weapon, the stats and the
  // damage roll are even read. Everything above this branch — the slot walk,
  // the MP charge, the zone check — is shared with a damage cast; everything
  // below it belongs to damage alone.
  // An unset effectKind is a row written before the column existed — db.init
  // seeds once per database, so an old card_definition row keeps it unset
  // until seedCards runs again — and it reproduces the behaviour those rows
  // were written under: every card shipped before the discriminator existed
  // dealt damage. Content omitting the field means the same thing.
  const effectKind = def?.effectKind?.tag ?? 'damage';
  if (def && effectKind === 'taunt') {
    _tauntEnemy(ctx, e, attacker.characterId);
    return;
  }

  const weapon = _findEquippedWeapon(ctx, attacker.characterId);
  const weaponSchool = (weapon?.weaponSchool?.tag ?? 'physical') as
    'physical' | 'magical';
  const weaponWidth = weapon?.geometryWidth ?? 0.4;
  const weaponRange = weapon?.geometryRange ?? 150;
  // A seeded main_hand always carries both, because content validation requires
  // them. The fallback is for a row written before the columns existed —
  // db.init seeds once per database, so an old row keeps them unset until
  // seedItems runs again — and it reproduces the behaviour those rows were
  // written under: 1.0 for the weapon's own school, the bare-handed figure for
  // the other. Defaulting either side to 1.0 outright would hand a staff the
  // whole of physicalAttack, which is the opposite of what it declares.
  const legacyAffinity = (school: 'physical' | 'magical') =>
    weaponSchool === school ? 1 : CONFIG.combat.bareHandedMagicAffinity;
  const affinities = resolveWeaponAffinities(
    weapon
      ? {
          physicalAffinity:
            weapon.physicalAffinity ?? legacyAffinity('physical'),
          magicAffinity: weapon.magicAffinity ?? legacyAffinity('magical'),
        }
      : null,
    CONFIG.combat.bareHandedMagicAffinity,
  );
  const attackerStats = buildEffectiveStats(ctx, attacker);

  let cardBasePower: number;
  let cardSchool: 'physical' | 'magical';
  let cardBaseShape: 'cone' | 'line' | 'arc' | 'circle';

  if (def) {
    cardBasePower = def.basePower;
    cardSchool = def.scalingSchool.tag as 'physical' | 'magical';
    cardBaseShape = def.baseShape.tag as 'cone' | 'line' | 'arc' | 'circle';
  } else {
    // Bare weapon swing — no card. Feeds the weapon's own weaponDamage stat
    // through the same scaling/mitigation pipeline as a card cast.
    cardBasePower = attackerStats.weaponDamage;
    cardSchool = weaponSchool;
    cardBaseShape = (weapon?.geometryShape?.tag ?? 'cone') as
      'cone' | 'line' | 'arc' | 'circle';
  }

  const result = resolveHit({
    cardBasePower,
    cardMergeLevel: 0,
    cardSchool,
    cardBaseShape,
    characterLevel: attacker.level,
    weaponPhysicalAffinity: affinities.physical,
    weaponMagicAffinity: affinities.magical,
    weaponWidth,
    weaponRange,
    attackerStats,
    defenderStats: EMPTY_STAT_BLOCK, // enemies have no gear/stats yet
    randomRoll: ctx.random(),
  });

  // Threat accrues from damage actually dealt, scaled by the attacker's own
  // threatModifier — the number that decides who an enemy turns on is the one
  // the fight produced, not a timer or a proximity check.
  _addThreat(
    ctx,
    e.enemyId,
    attacker.characterId,
    result.damage * attackerStats.threatModifier,
  );

  const newHp = e.currentHp - result.damage;
  if (newHp <= 0) {
    ctx.db.enemy.enemyId.update({ ...e, currentHp: 0, alive: false });
    // The enemy is gone, and so is the ledger that only meant anything while
    // there was an enemy left to re-target by.
    _clearThreat(ctx, e.enemyId);
    // Schedule respawn, at the configured delay
    ctx.db.enemyRespawnSchedule.insert({
      scheduledId: 0n,
      scheduledAt: ScheduleAt.time(
        ctx.timestamp.microsSinceUnixEpoch + ENEMY_RESPAWN_US,
      ),
      enemyId: e.enemyId,
    });
    // Reward scales with the gap between the killer and what they killed:
    // trivial mobs pay nothing, above-level mobs pay a capped bonus — and
    // a killer who has out-levelled the enemy's whole zone earns nothing
    // there at all, checked ahead of the curve rather than clamped after.
    const killZone = ctx.db.zone.zoneId.find(e.zoneId);
    const xp = computeKillXpReward(
      CONFIG.xp.baseMonsterXp,
      e.level,
      attacker.level,
      killZone?.maxLevel,
      CONFIG.xp.levelDiffPenalty,
    );
    if (xp > 0) _grantXp(ctx, attacker, BigInt(xp));
    // Money drops with the kill and dies with whoever is carrying it when
    // they do. The rate is an operator dial; the eligibility is XP's own, so
    // a kill that paid no XP pays no marks either.
    _grantMarks(
      ctx,
      attacker.characterId,
      BigInt(computeKillMarks(CONFIG.currency.marksPerKill, xp)),
    );
    // Independent drop rolls, level-gated + rarity-weighted (see BALANCE.md).
    _dropCardFromEnemy(ctx, e, attacker);
    _dropItemFromEnemy(ctx, e, attacker);
  } else {
    ctx.db.enemy.enemyId.update({ ...e, currentHp: newHp });
  }
}

/**
 * heal_characters — resolve a friendly cast against the characters it reached.
 *
 * The sibling of damageEnemy for a card whose effectKind is `heal`: the client
 * says which of its own characters the cast reached, the server derives the
 * card from the caller's own hand slot exactly as damageEnemy does, and then
 * decides what the heal is worth and how much of it each target can take. No
 * argument can name a card definition, and a card that does not heal is
 * refused by the shared preamble before anything is stamped or charged.
 */
export const healCharacters = realizes(
  SwTraceables.SW_095_A_HEAL_CAST_LANDS_ON_CHARACTERS_CLAMPS_TO_MISSING_HP_AND_STAMPS_NO_COMBAT_CLOCK,
  concerns(
    [
      ConTraceables.CON_039_A_CAST_FROM_AN_UNEQUIPPED_HAND_SLOT_IS_REJECTED_NOT_IGNORED,
      ConTraceables.CON_040_A_CAST_THE_CALLER_CANNOT_PAY_FOR_IS_REJECTED_WHOLE_AND_ITS_MP_IS_DEDUCTED_WITH_ITS_DAMAGE,
    ] as const,
    db.reducer(
      { handSlot: t.i32(), characterIds: t.array(t.u64()) },
      (ctx, { handSlot, characterIds }) => {
        const char = activeCharacter(ctx);
        if (!char) throw new SenderError('No active character');

        // Ahead of any target read: a cast from an empty slot, or a card that
        // does not heal, is a desynchronised client and must be reported rather
        // than absorbed by the quiet skip a dead target gets below.
        const def = _beginCast(ctx, char, handSlot, 'heal');

        // A list naming one character many times buys one heal for one cost.
        for (const targetId of new Set(characterIds))
          _resolveCastHeal(ctx, char.characterId, def, targetId);
      },
    ),
  ),
);

/**
 * One target's share of a heal. The caster's row is re-read each time: the
 * preamble has already rewritten it with the cast's own MP deduction, so the
 * local `char` is not the row the effective stats should be read from.
 *
 * A dead target is a quiet skip — permadeath is not undone by a heal, and the
 * race between a cast and a fall is ordinary — while an out-of-zone target is
 * a refusal, because two sides disagreeing about where anybody stands is the
 * desynchronisation a skip would hide.
 */
function _resolveCastHeal(
  ctx: any,
  characterId: bigint,
  def: any,
  targetId: bigint,
): void {
  const caster = ctx.db.character.characterId.find(characterId);
  if (!caster) return;
  const target = ctx.db.character.characterId.find(targetId);
  if (!target || !target.alive) return;
  if (target.zoneId !== caster.zoneId)
    throw new SenderError('Target not in same zone');

  // The target's maximum is not a column: a character row carries currentHp
  // and the effective stats it is measured against carry the rest.
  const targetMaxHp = buildEffectiveStats(ctx, target).maxHp;
  const landed = clampHealToMissingHp(
    resolveHeal({
      cardBasePower: def.basePower,
      characterLevel: caster.level,
      healerStats: buildEffectiveStats(ctx, caster),
    }),
    target.currentHp,
    targetMaxHp,
  );
  if (landed <= 0) return;

  // Unlike the enemy branch above, nothing here moves a clock: healing is not
  // an attack, and stamping it would spend the healer's own regen window.
  ctx.db.character.characterId.update({
    ...target,
    currentHp: target.currentHp + landed,
  });
}

/**
 * How far above the enemy's own level a definition may still be eligible.
 * Headroom inside the enemy's band — not a reintroduction of the killer's level.
 */
const DROP_LEVEL_HEADROOM = 2;

/**
 * Roll a ground card drop when an enemy dies. Rarity-weighted, and gated by the
 * ENEMY's level rather than the killer's, so a level-2 wolf drops level-2 loot
 * no matter who kills it.
 */
const _dropCardFromEnemy = realizes(
  [
    SwTraceables.SW_015_CARD_AND_ITEM_DROPS_ARE_INDEPENDENT_PER_DEATH_ROLLS,
    SwTraceables.SW_037_DROP_ELIGIBILITY_FILTERS_TO_THE_ENEMYS_LEVEL_PLUS_TWO,
  ] as const,
  concerns(
    ConTraceables.CON_006_DUPLICATE_DROPS_ARE_INTENTIONAL_NEVER_DEDUPLICATED,
    function _dropCardFromEnemy(ctx: any, e: any, _char: any): void {
      if (ctx.random() >= CONFIG.dropRates.cards.baseChance) return;
      const maxLevel = e.level + DROP_LEVEL_HEADROOM;
      const allDefs = [...ctx.db.cardDefinition];
      const eligible = allDefs
        .filter((def: any) => def.minCharacterLevel <= maxLevel)
        .map((def: any) => ({ ...def, rarity: def.rarity.tag }));
      const def = pickLevelAndRarityGated(
        eligible,
        ctx.random(),
        ctx.random(),
        CONFIG.dropRates.cards.rarityWeights,
      );
      if (!def) return;
      ctx.db.cardDrop.insert({
        dropId: 0n,
        cardDefId: def.cardDefId,
        zoneId: e.zoneId,
        posX: e.posX,
        posY: e.posY,
        createdAt: ctx.timestamp,
      });
    },
  ),
);

/**
 * Roll a ground item drop when an enemy dies. Rarity-weighted, gated by the
 * enemy's level plus headroom, independent of the card drop roll.
 */
const _dropItemFromEnemy = realizes(
  SwTraceables.SW_037_DROP_ELIGIBILITY_FILTERS_TO_THE_ENEMYS_LEVEL_PLUS_TWO,
  concerns(
    ConTraceables.CON_006_DUPLICATE_DROPS_ARE_INTENTIONAL_NEVER_DEDUPLICATED,
    function _dropItemFromEnemy(ctx: any, e: any, _char: any): void {
      if (ctx.random() >= CONFIG.dropRates.gear.baseChance) return;
      const maxLevel = e.level + DROP_LEVEL_HEADROOM;
      const allDefs = [...ctx.db.itemDefinition];
      const eligible = allDefs
        .filter((def: any) => def.minLevel <= maxLevel)
        .map((def: any) => ({ ...def, rarity: def.rarity.tag }));
      const def = pickLevelAndRarityGated(
        eligible,
        ctx.random(),
        ctx.random(),
        CONFIG.dropRates.gear.rarityWeights,
      );
      if (!def) return;
      ctx.db.itemDrop.insert({
        itemDropId: 0n,
        itemDefId: def.itemDefId,
        zoneId: e.zoneId,
        posX: e.posX,
        posY: e.posY,
        createdAt: ctx.timestamp,
      });
    },
  ),
);

/** pickupCard — player picks up a ground drop within 80 px. */
export const pickupCard = realizes(
  SwTraceables.SW_018_GROUND_DROPS_DESPAWN_IN_60S_AND_NEED_80PX_TO_PICK_UP,
  db.reducer({ dropId: t.u64() }, (ctx, { dropId }) => {
    const char = activeCharacter(ctx);
    if (!char) throw new SenderError('No active character');

    const drop = ctx.db.cardDrop.dropId.find(dropId);
    if (!drop) throw new SenderError('Drop not found');
    if (drop.zoneId !== char.zoneId)
      throw new SenderError('Drop not in same zone');

    const dx = char.posX - drop.posX;
    const dy = char.posY - drop.posY;
    if (dx * dx + dy * dy > PICKUP_RANGE_SQ)
      throw new SenderError('Too far from drop');

    ctx.db.cardInstance.insert({
      cardInstanceId: 0n,
      ownerIdentity: ctx.sender,
      cardDefId: drop.cardDefId,
      mergeLevel: 0,
      attuned: false,
    });
    ctx.db.cardDrop.dropId.delete(dropId);

    const def = ctx.db.cardDefinition.cardDefId.find(drop.cardDefId);
    console.log(
      `[pickup] ${def?.name ?? '?'} → ${ctx.sender.toHexString().slice(0, 8)}...`,
    );
  }),
);

/**
 * pickupItem — player picks up a ground item drop within 80 px.
 * ItemInstance is CHARACTER-owned (unlike CardInstance, which is account-owned) —
 * it dies with the character on permadeath, so ownerCharacterId is always the FK
 * that matters here, not the account identity.
 */
export const pickupItem = realizes(
  SwTraceables.SW_018_GROUND_DROPS_DESPAWN_IN_60S_AND_NEED_80PX_TO_PICK_UP,
  db.reducer({ dropId: t.u64() }, (ctx, { dropId }) => {
    const char = activeCharacter(ctx);
    if (!char) throw new SenderError('No active character');

    const drop = ctx.db.itemDrop.itemDropId.find(dropId);
    if (!drop) throw new SenderError('Drop not found');
    if (drop.zoneId !== char.zoneId)
      throw new SenderError('Drop not in same zone');

    const dx = char.posX - drop.posX;
    const dy = char.posY - drop.posY;
    if (dx * dx + dy * dy > PICKUP_RANGE_SQ)
      throw new SenderError('Too far from drop');

    // Refused, and the drop stays where it is on its own despawn clock — a bag
    // emptied or widened in time can still come back for it. Deleting it to let
    // the call succeed would destroy the item the player was reaching for.
    if (!hasRoomForOne(_carriedItemCount(ctx, char.characterId), char.bagSlots))
      throw new SenderError('Bag is full');

    ctx.db.itemInstance.insert({
      itemInstanceId: 0n,
      ownerCharacterId: char.characterId,
      itemDefId: drop.itemDefId,
      quantity: 1,
    });
    ctx.db.itemDrop.itemDropId.delete(dropId);

    const def = ctx.db.itemDefinition.itemDefId.find(drop.itemDefId);
    console.log(
      `[pickup] ${def?.name ?? '?'} → ${ctx.sender.toHexString().slice(0, 8)}...`,
    );
  }),
);

/**
 * spawnItemDrop — put one ground item drop on the caller's own tile.
 * Useful for testing; the probability roll in `_dropItemFromEnemy` is the only
 * other way an `itemDrop` row gets made, and it gives the caller no say in
 * *which* item lands. A suite that needs one particular item therefore has to
 * kill until the dice hand it over, and a red run there reports luck rather
 * than the diff under review.
 *
 * It skips that roll and the enemy-level eligibility filter on purpose —
 * everything downstream of the row is untouched, so a caller still walks the
 * real path: proximity pickup, bag room, the despawn clock, permadeath. It
 * writes no `itemInstance`: the item still has to be picked up like any other.
 */
// Takes the character to drop beside, for the same reason `grant_xp` does.
export const spawnItemDrop = db.reducer(
  { characterId: t.u64(), itemDefId: t.u64() },
  (ctx, { characterId, itemDefId }) => {
    _requireOwner(ctx, 'spawn_item_drop');
    const char = ctx.db.character.characterId.find(characterId);
    if (!char) throw new SenderError(`No character ${characterId}`);
    if (!ctx.db.itemDefinition.itemDefId.find(itemDefId))
      throw new SenderError(`No item definition ${itemDefId}`);

    ctx.db.itemDrop.insert({
      itemDropId: 0n,
      itemDefId,
      zoneId: char.zoneId,
      posX: char.posX,
      posY: char.posY,
      createdAt: ctx.timestamp,
    });
  },
);

/** cardDropCleanup — runs every 10 s, deletes card AND item drops older than 60 s. */
export const cardDropCleanup = realizes(
  SwTraceables.SW_018_GROUND_DROPS_DESPAWN_IN_60S_AND_NEED_80PX_TO_PICK_UP,
  db.reducer({ scheduleRow: cardDropCleanupRow }, (ctx, _args: any) => {
    const maxAgeUs = DROP_DESPAWN_US;
    for (const drop of ctx.db.cardDrop) {
      if (
        ctx.timestamp.microsSinceUnixEpoch -
          drop.createdAt.microsSinceUnixEpoch >=
        maxAgeUs
      ) {
        ctx.db.cardDrop.dropId.delete(drop.dropId);
      }
    }
    for (const drop of ctx.db.itemDrop) {
      if (
        ctx.timestamp.microsSinceUnixEpoch -
          drop.createdAt.microsSinceUnixEpoch >=
        maxAgeUs
      ) {
        ctx.db.itemDrop.itemDropId.delete(drop.itemDropId);
      }
    }
  }),
);

// ═══════════════════════════════════════════════════════════════════════════════
// REDUCERS — resource regeneration
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * resourceRegen — one scheduled pass over every alive character, paying each
 * one's HP and MP from its effective rates.
 *
 * Rates come from buildEffectiveStats, not RACE_BASE, so a gear line that
 * modifies either rate works without this reducer knowing gear exists. The
 * arithmetic and the gate are pure functions in rules/regen.ts; this reducer
 * only gathers the row, hands over the numbers, and writes the result — and
 * only when there is a result to write, so an idle server of full-health
 * characters produces no subscription traffic at all.
 */
export const resourceRegen = concerns(
  SysTraceables.SYS_016_CHARACTERS_RECOVER_HP_AND_MP_OUT_OF_COMBAT,
  realizes(
    [
      SwTraceables.SW_059_ONE_REGEN_TICK_RESTORES_EVERY_ALIVE_CHARACTERS_HP_AND_MP,
      ArchTraceables.ARCH_015_REGEN_IS_ONE_GLOBAL_SCHEDULE_SIZED_BY_CONFIG,
      ConTraceables.CON_037_REGEN_ONLY_ADDS_INSIDE_A_LIVING_CHARACTERS_HEADROOM,
    ] as const,
    db.reducer({ scheduleRow: resourceRegenRow }, (ctx, _args: any) => {
      const now = ctx.timestamp.microsSinceUnixEpoch;

      for (const char of ctx.db.character) {
        // A dead character's row persists with its diedAt stamp for the death
        // summary; `alive` is the only thing keeping regen off a corpse.
        if (!char.alive) continue;

        const stats = buildEffectiveStats(ctx, char);

        const hpInput = {
          ratePerSecond: stats.hpRegen,
          windowStartMicros: hpWindowStartMicros(
            char.lastHpRegenAt.microsSinceUnixEpoch,
            char.lastCombatAt?.microsSinceUnixEpoch,
            CONFIG.regen.outOfCombatSeconds,
          ),
          nowMicros: now,
          current: char.currentHp,
          max: stats.maxHp,
        };
        const mpInput = {
          ratePerSecond: stats.mpRegen,
          windowStartMicros: char.lastMpRegenAt.microsSinceUnixEpoch,
          nowMicros: now,
          current: char.currentMp,
          max: stats.maxMp,
        };

        const hp = computeRegenTick(hpInput);
        const mp = computeRegenTick(mpInput);
        if (nothingToPay(hpInput, hp) && nothingToPay(mpInput, mp)) continue;

        ctx.db.character.characterId.update({
          ...char,
          currentHp: char.currentHp + hp.granted,
          currentMp: char.currentMp + mp.granted,
          lastHpRegenAt: new Timestamp(hp.paidUpToMicros),
          lastMpRegenAt: new Timestamp(mp.paidUpToMicros),
        });
      }
    }),
  ),
);

// ─── Chase AI ─────────────────────────────────────────────────────────────────
// Tuning constants and the aggro/chase/telegraph/reset decision logic now live
// in ./rules/enemyAi.ts as pure functions — this reducer module only gathers
// the candidates/target from ctx.db, calls into rules/, and writes the result.

/** Every threat row held against one enemy, in table order. */
function _threatRows(ctx: any, enemyId: bigint): any[] {
  return [...ctx.db.enemyThreat.by_enemy.filter(enemyId)];
}

/**
 * Every threat row an enemy holds, offered together with what its holder is
 * now — position, zone and liveness — so eligibility is a pure decision over
 * rows: a row whose character is gone is a record of past damage, not a
 * challenger.
 *
 * Both the taunt write and the re-target decision gather the ledger through
 * here. Two copies of this loop would drift, and a taunt measured over a
 * different set of characters than the decision that has to accept it would
 * quietly break the band the taunt promises to clear.
 */
function _threatChallengers(ctx: any, enemyId: bigint): ThreatChallenger[] {
  const challengers: ThreatChallenger[] = [];
  for (const row of _threatRows(ctx, enemyId)) {
    const holder = ctx.db.character.characterId.find(row.characterId);
    if (!holder) continue;
    challengers.push({
      ...row,
      damageThreat: row.damageThreat ?? 0,
      posX: holder.posX,
      posY: holder.posY,
      zoneId: holder.zoneId,
      alive: holder.alive,
    });
  }
  return challengers;
}

/**
 * Add `amount` to one (enemy, character) pair's threat, inserting the row on
 * first contact. Threat only ever grows within an enemy's life — nothing in
 * the system decays it, which is what makes the accumulated number a durable
 * record of who has been carrying the fight.
 */
const _addThreat = realizes(
  SwTraceables.SW_071_DAMAGE_DEALT_TO_AN_ENEMY_ACCUMULATES_THREAT_SCALED_BY_THE_ATTACKERS_THREAT_MODIFIER,
  concerns(
    ConTraceables.CON_046_THREAT_ONLY_GROWS_WITHIN_AN_ENEMYS_LIFE_AND_NOTHING_EVER_DECAYS_IT,
    function _addThreat(
      ctx: any,
      enemyId: bigint,
      characterId: bigint,
      amount: number,
    ): void {
      const existing = _threatRows(ctx, enemyId).find(
        (row) => row.characterId === characterId,
      );
      if (existing) {
        ctx.db.enemyThreat.threatId.update({
          ...existing,
          threat: existing.threat + amount,
          // Tracked beside `threat`, never instead of it: damage still adds to
          // the standing a taunt may already have raised. This column is only
          // what the taunt rule measures the next challenger from.
          damageThreat: (existing.damageThreat ?? 0) + amount,
        });
        return;
      }
      ctx.db.enemyThreat.insert({
        threatId: 0n,
        enemyId,
        characterId,
        threat: amount,
        damageThreat: amount,
      });
    },
  ),
);

/**
 * What a taunt writes, in the order that keeps both writes.
 *
 * 1. **Combat initialisation.** A taunt that pulls an idle enemy is a hostile
 *    action like any other, so it runs the acquisition instead of waiting for
 *    the proximity rule to notice: while the enemy is still `idle` and the
 *    caster is one it could turn on, it goes straight to `chasing` with the
 *    caster as its target. That is what makes an opening taunt an opening, and
 *    it is also why acquisition is no longer proximity's alone.
 * 2. **The parity threat write**, measured over the ledger as step 1 left it.
 * 3. **The forced-target write**, last.
 *
 * The order is the contract, not an accident of how the body reads. Step 1 is
 * the step that rewrites the enemy row wholesale, and the ledger this rule
 * writes into is the table cleared wholesale at death, at reset and when a
 * reset lands — so both of the taunt's own writes come *after* the step that
 * could undo them, never before. Swap step 1 and step 3 and the
 * acquisition's update, built from the row this cast read before writing,
 * carries no window at all: the taunt buys a target the enemy never keeps,
 * and the parity figure is all that is left of it.
 *
 * The ledger itself is gathered with what each holder is now — position, zone
 * and liveness — because the figure is measured over the characters this enemy
 * can actually fight, not over every row ever written against it.
 */
const _tauntEnemy = realizes(
  SwTraceables.SW_075_A_TAUNT_SETS_ITS_CASTERS_THREAT_AT_PARITY_WITH_THE_HIGHEST_ELIGIBLE_STANDING_ON_THAT_ENEMY,
  concerns(
    ConTraceables.CON_048_A_TAUNT_NEVER_LOWERS_ITS_CASTERS_THREAT,
    function _tauntEnemy(ctx: any, e: any, characterId: bigint): void {
      // (1) Combat initialisation, ahead of both of this cast's own writes.
      let enemy = ctx.db.enemy.enemyId.find(e.enemyId);
      if (!enemy) return;
      const caster = ctx.db.character.characterId.find(characterId);
      if (
        enemy.aggroState.tag === 'idle' &&
        caster &&
        isWithinThreatReach(caster, enemy, CONFIG.enemies)
      ) {
        const acquired = {
          ...enemy,
          aggroState: { tag: 'chasing' },
          targetCharacterId: characterId,
        };
        ctx.db.enemy.enemyId.update(acquired);
        enemy = acquired;
      }

      // (2) Parity threat, over the ledger as (1) left it.
      const rows = _threatRows(ctx, e.enemyId);
      const challengers = _threatChallengers(ctx, e.enemyId);

      const threat = computeTauntThreat(
        challengers,
        characterId,
        enemy,
        CONFIG.enemies,
      );
      const existing = rows.find((row) => row.characterId === characterId);
      if (existing) {
        ctx.db.enemyThreat.threatId.update({ ...existing, threat });
      } else {
        ctx.db.enemyThreat.insert({
          threatId: 0n,
          enemyId: e.enemyId,
          characterId,
          threat,
          // A taunt earns standing, not damage: the caster has dealt none here.
          damageThreat: 0,
        });
      }

      // (3) The window, last, re-read so it lands on the row step 1 wrote.
      // A real `Timestamp`, not a bare `{ microsSinceUnixEpoch }` object: the
      // column serializer reads the class's own field, and a plain object has
      // none — it would be converted to `BigInt(undefined)` on the way in.
      const fresh = ctx.db.enemy.enemyId.find(e.enemyId) ?? enemy;
      ctx.db.enemy.enemyId.update({
        ...fresh,
        forcedTargetCharacterId: characterId,
        forcedTargetUntil: new Timestamp(
          ctx.timestamp.microsSinceUnixEpoch +
            // Rounded, not truncated: `BigInt` throws on a fraction, so a
            // tuning value like 1.5s would abort the cast rather than shorten
            // the window.
            BigInt(Math.round(TAUNT_FORCED_TARGET_SECONDS * 1_000_000)),
        ),
      });
    },
  ),
);

/** Drop every threat row an enemy holds — on death, on reset, on a new fight. */
const _clearThreat = realizes(
  SwTraceables.SW_073_AN_ENEMYS_THREAT_ROWS_ARE_CLEARED_WHEN_IT_DIES_AND_WHEN_IT_RESETS,
  function _clearThreat(ctx: any, enemyId: bigint): void {
    for (const row of _threatRows(ctx, enemyId))
      ctx.db.enemyThreat.threatId.delete(row.threatId);
  },
);

/**
 * Ask the forced-target gate what, if anything, this enemy may be forced onto
 * right now. The row is not written here — the caller that discovers an
 * expired window is the one that clears it, so the write sits beside the
 * decision that made it rather than inside a helper nothing can see.
 *
 * `null` from `ctx.db.character` means the caster row is gone, which the gate
 * reads as ineligible rather than as expired: the window then runs out on the
 * next tick that asks, instead of being cleared early for a character that
 * might be back.
 */
const _forcedTargetDecision = realizes(
  SwTraceables.SW_084_A_TAUNT_FORCES_ITS_TARGET_FOR_A_WINDOW_AHEAD_OF_EVERY_OTHER_RULE_AND_ONLY_WHILE_THAT_TARGET_IS_ELIGIBLE,
  function _forcedTargetDecision(ctx: any, e: any): ForcedTargetDecision {
    // Both columns are normalised to `undefined`: the rules gate is typed on
    // it, and an unset option column has read back as either.
    const forcedId: bigint | undefined = e.forcedTargetCharacterId ?? undefined;
    // Read the expiry off the column the way every other timestamp column here
    // is read: as its micros, not as the `Timestamp` wrapper. The gate compares
    // micros to micros, and a wrapper has no `valueOf` to coerce it with.
    const until = e.forcedTargetUntil;
    return decideForcedTarget(
      forcedId,
      until?.microsSinceUnixEpoch,
      ctx.timestamp.microsSinceUnixEpoch,
      forcedId === undefined
        ? null
        : (ctx.db.character.characterId.find(forcedId) ?? null),
      e,
      CONFIG.enemies,
    );
  },
);

/**
 * Drop a forced target whose window has closed, and return the row to go on
 * with. Called once per enemy per tick, ahead of every state branch: expiry is
 * a fact about the clock rather than about the state the enemy happens to be
 * in, so a window nobody may use any more is cleared by the tick that finds it
 * gone — including in `resetting`, whose branch never consults the target.
 */
function _expireForcedTarget(ctx: any, e: any): any {
  if (e.forcedTargetCharacterId === undefined) return e;
  if (_forcedTargetDecision(ctx, e).kind !== 'expired') return e;
  const cleared = {
    ...e,
    forcedTargetCharacterId: undefined,
    forcedTargetUntil: undefined,
  };
  ctx.db.enemy.enemyId.update(cleared);
  return cleared;
}

/**
 * Re-point an engaged enemy at whoever has earned it, and return the row to
 * keep writing this tick.
 *
 * Only ever consulted while the enemy still holds a live target: a target
 * that has died or vanished keeps precedence, because target loss is what
 * sends an enemy back to reset and quieting that over with the next highest
 * damage number would silently change what a dead target costs. Acquisition
 * is untouched for the same reason — this runs in the combat states only,
 * and the closest-character-in-range rule still owns how a fight starts.
 *
 * A challenger is only offered if it is alive, in the enemy's own zone and
 * within deaggroRangePx of it: a character the enemy cannot reach could win
 * the target and then lose it to that same tick's deaggro, walking home
 * healing while the character actually in reach went unfought.
 */
const _retargetOnThreat = concerns(
  ConTraceables.CON_047_ACQUISITION_STAYS_PROXIMITY_BASED_BECAUSE_THREAT_RETARGETS_A_FIGHT_AND_NEVER_STARTS_ONE,
  function _retargetOnThreat(ctx: any, e: any): any {
    // Ahead of the ordinary decision, as the issue requires: a forced target
    // that is still inside its window and still eligible *is* the target, and
    // nothing below this line gets a vote. One that is set but not eligible
    // falls through untouched, so a frame of ineligibility does not spend the
    // window the taunt paid for.
    // 'expired' cannot be reached from here: `enemyTick` sweeps the window
    // ahead of every branch, so by the time this runs the target is either
    // live or already gone.
    const forced = _forcedTargetDecision(ctx, e);
    if (forced.kind === 'force') {
      if (e.targetCharacterId === forced.characterId) return e;
      const updated = { ...e, targetCharacterId: forced.characterId };
      ctx.db.enemy.enemyId.update(updated);
      return updated;
    }

    const current = e.targetCharacterId;
    if (current === undefined) return e;
    const held = ctx.db.character.characterId.find(current);
    if (!held || !held.alive) return e;
    // A held target kited out of reach keeps the enemy until the state
    // machine deaggros it. Re-targeting here would read its threat as zero,
    // because it is filtered out of its own comparison, and hand the enemy to
    // whichever bystander has landed a single hit — so kiting out of range
    // would cost the kiter nothing and the enemy would never reset.
    if (!isWithinThreatReach(held, e, CONFIG.enemies)) return e;

    const rows = _threatChallengers(ctx, e.enemyId);

    const next = pickThreatTarget(
      eligibleThreatChallengers(rows, e, CONFIG.enemies),
      current,
    );
    if (next === null || next === current) return e;
    const updated = { ...e, targetCharacterId: next };
    ctx.db.enemy.enemyId.update(updated);
    return updated;
  },
);

/** Every alive character in a zone, shaped as pure aggro candidates. */
function _aggroCandidates(ctx: any, zoneId: number): AggroCandidate[] {
  return [...ctx.db.character.by_zone.filter(zoneId)]
    .filter((c: any) => c.alive)
    .map((c: any) => ({
      characterId: c.characterId,
      posX: c.posX,
      posY: c.posY,
      alive: c.alive,
    }));
}

/**
 * Swing at the one character this enemy is holding: `damagePerHit` to
 * `targetCharacterId` and nobody else.
 *
 * Single-target by construction rather than by a radius that happens to contain
 * one person — it resolves against the target row, so a second character on the
 * same tile takes nothing. No geometry, no telegraph and no miss: an enemy that
 * could miss would make holding its attention a dice roll rather than a
 * position.
 *
 * Returns whether it landed, so the caller only stamps the swing clock when
 * there was something to swing at.
 */
const _fireBasicAttack = realizes(
  SwTraceables.SW_070_AN_ENEMY_IN_REACH_SWINGS_AT_ITS_OWN_TARGET_ON_ITS_OWN_CADENCE,
  function _fireBasicAttack(ctx: any, e: any): boolean {
    if (e.targetCharacterId === undefined) return false;
    const target = ctx.db.character.characterId.find(e.targetCharacterId);
    if (!target || !target.alive || target.zoneId !== e.zoneId) return false;

    // Same reasoning as the cast below: enemies carry no gear, so attackerLevel
    // 0 skips level scaling while the defender's real stats still mitigate.
    _resolveAndApplyDamage(ctx, target, {
      cardBasePower: e.damagePerHit,
      cardSchool: 'physical',
      cardBaseShape: e.castShape.tag,
      attackerStats: EMPTY_STAT_BLOCK,
      attackerLevel: 0,
    });
    return true;
  },
);

/** Fire the telegraphed AoE: damage every alive character still within attackRangePx. */
const _fireCast = realizes(
  SwTraceables.SW_012_TELEGRAPHED_CAST_FIRES_ONCE_AFTER_ITS_DURATION_HITTING_EVERYONE_IN_RANGE,
  function _fireCast(ctx: any, e: any): void {
    for (const c of [...ctx.db.character.by_zone.filter(e.zoneId)]) {
      if (!(c as any).alive) continue;
      if (
        distSq((c as any).posX, (c as any).posY, e.posX, e.posY) >
        e.attackRangePx * e.attackRangePx
      )
        continue;
      // Enemies have no gear/stats yet (flat castDamage), so attackerLevel 0 skips
      // level scaling — the defender's real effectiveStats still mitigate the hit.
      _resolveAndApplyDamage(ctx, c, {
        cardBasePower: e.castDamage,
        cardSchool: 'physical',
        cardBaseShape: e.castShape.tag,
        attackerStats: EMPTY_STAT_BLOCK,
        attackerLevel: 0,
      });
    }
  },
);

/**
 * enemyTick — runs every 500 ms (Interval schedule, row never deleted).
 * Drives a five-state aggro machine per enemy:
 *   idle → chasing → casting → cooldown → (chasing | casting) or resetting → idle
 * Damage fires only after castDurationSeconds, hitting every character in the AoE.
 */
export const enemyTick = realizes(
  ArchTraceables.ARCH_004_ENEMY_TICK_IS_ONE_SCHEDULED_REDUCER_DRIVING_A_FIVE_STATE_MACHINE,
  concerns(
    SysTraceables.SYS_003_ENEMIES_AGGRO_CHASE_AND_ATTACK_UNDER_SERVER_AUTHORITY,
    db.reducer({ scheduleRow: enemyTickRow }, (ctx, _args: any) => {
      for (const seeded of ctx.db.enemy) {
        if (!seeded.alive) continue;
        // Re-bound whenever a branch re-targets, so every later
        // `update({ ...e })` in the same tick carries the row it just wrote
        // rather than clobbering it with the one it read.
        let e = seeded;

        // A taunt's window is a fact about the clock, not about the state the
        // enemy is in, so it is swept here — ahead of every branch, including
        // the ones that never consult the target — rather than where it is
        // read. An enemy that sits in `resetting` past its window drops it
        // all the same.
        e = _expireForcedTarget(ctx, e);

        const state = e.aggroState.tag as
          'idle' | 'chasing' | 'casting' | 'cooldown' | 'resetting';

        if (state === 'idle') {
          // A live forced target is a second acquisition path, and it comes
          // first: an opening taunt has already said who this fight is with,
          // and proximity is the rule that applies when nobody has. The gate
          // only ever offers a target this enemy could turn on, so an idle
          // enemy is still never handed to somebody outside its own zone or
          // beyond `deaggroRangePx`.
          //
          // That bound is `deaggroRangePx`, not the `aggroRangePx` proximity
          // acquires at, so a taunt does reach further than walking up would.
          // The two rules do not agree on reach, and are not meant to: what
          // they agree on is that a forced target is one the enemy can chase
          // without the very next tick deaggroing from it.
          const forced = _forcedTargetDecision(ctx, e);
          const target =
            forced.kind === 'force'
              ? { characterId: forced.characterId }
              : findClosestInRange(
                  _aggroCandidates(ctx, e.zoneId),
                  e.posX,
                  e.posY,
                  CONFIG.enemies,
                );
          if (target) {
            // No clear here. The ledger was emptied when this enemy arrived
            // home, so anything on it was banked by someone attacking it where
            // it stands — including the opener who hit first and is about to
            // be passed over by the proximity rule. Wiping it would discard
            // exactly the damage that should win the fight back.
            ctx.db.enemy.enemyId.update({
              ...e,
              aggroState: { tag: 'chasing' },
              targetCharacterId: target.characterId,
            });
          }
        } else if (state === 'chasing') {
          e = _retargetOnThreat(ctx, e);
          const target =
            e.targetCharacterId !== undefined
              ? ctx.db.character.characterId.find(e.targetCharacterId)
              : null;

          const decision = decideChasing(
            e.posX,
            e.posY,
            target ?? null,
            CONFIG.enemies,
          );
          if (decision.kind === 'targetLost') {
            _clearThreat(ctx, e.enemyId);
            ctx.db.enemy.enemyId.update({
              ...e,
              aggroState: { tag: 'resetting' },
              targetCharacterId: undefined,
            });
          } else if (decision.kind === 'deaggro') {
            _clearThreat(ctx, e.enemyId);
            ctx.db.enemy.enemyId.update({
              ...e,
              aggroState: { tag: 'resetting' },
              lastSeenTargetAt: ctx.timestamp,
            });
          } else if (decision.kind === 'inAttackRange') {
            // Arrival goes to `cooldown`, not straight to `casting`: that state
            // owns the cast timer and now also owns the swing, so a mob that
            // reaches its target starts hitting it either way. Entering
            // `casting` here consulted no timer, which is how stepping out of
            // the telegraph and back used to refund the cast's cooldown.
            ctx.db.enemy.enemyId.update({
              ...e,
              aggroState: { tag: 'cooldown' },
            });
          } else {
            ctx.db.enemy.enemyId.update({
              ...e,
              posX: decision.posX,
              posY: decision.posY,
            });
          }
        } else if (state === 'casting') {
          e = _retargetOnThreat(ctx, e);
          // Check whether the cast duration has elapsed
          if (e.castStartedAt === undefined) continue;
          if (
            hasCastElapsed(
              ctx.timestamp.microsSinceUnixEpoch,
              e.castStartedAt.microsSinceUnixEpoch,
              e.castDurationSeconds,
            )
          ) {
            _fireCast(ctx, e);
            ctx.db.enemy.enemyId.update({
              ...e,
              aggroState: { tag: 'cooldown' },
              castStartedAt: undefined,
              lastAttackAt: ctx.timestamp,
            });
          }
        } else if (state === 'cooldown') {
          e = _retargetOnThreat(ctx, e);
          const target =
            e.targetCharacterId !== undefined
              ? ctx.db.character.characterId.find(e.targetCharacterId)
              : null;

          const decision = decideCooldown(
            e.posX,
            e.posY,
            target ?? null,
            ctx.timestamp.microsSinceUnixEpoch,
            e.lastAttackAt !== undefined
              ? e.lastAttackAt.microsSinceUnixEpoch
              : null,
            e.attackCooldownSeconds,
            CONFIG.enemies,
          );
          if (decision.kind === 'targetLost') {
            _clearThreat(ctx, e.enemyId);
            ctx.db.enemy.enemyId.update({
              ...e,
              aggroState: { tag: 'resetting' },
              targetCharacterId: undefined,
            });
          } else if (decision.kind === 'reengage') {
            // Target moved out of attack range mid-cooldown — re-engage by chasing.
            ctx.db.enemy.enemyId.update({
              ...e,
              aggroState: { tag: 'chasing' },
            });
          } else if (decision.kind === 'recast') {
            ctx.db.enemy.enemyId.update({
              ...e,
              aggroState: { tag: 'casting' },
              castStartedAt: ctx.timestamp,
            });
          } else if (
            decideBasicAttack(
              ctx.timestamp.microsSinceUnixEpoch,
              e.lastBasicAttackAt !== undefined
                ? e.lastBasicAttackAt.microsSinceUnixEpoch
                : null,
              CONFIG.enemies.basicAttackSeconds,
            )
          ) {
            // 'wait' — the cast is still cooling, which is exactly when the
            // swing happens. Stamped only if it landed, so a vanished target
            // does not consume the cadence.
            if (_fireBasicAttack(ctx, e)) {
              // Re-read: the swing can have killed the target, and _handleDeath
              // rewrites rows this update would otherwise clobber with a stale
              // copy.
              const fresh = ctx.db.enemy.enemyId.find(e.enemyId);
              if (fresh)
                ctx.db.enemy.enemyId.update({
                  ...fresh,
                  lastBasicAttackAt: ctx.timestamp,
                });
            }
          }
        } else if (state === 'resetting') {
          const decision = decideResetting(
            e.posX,
            e.posY,
            e.spawnX,
            e.spawnY,
            e.currentHp,
            e.maxHp,
            _aggroCandidates(ctx, e.zoneId),
            CONFIG.enemies,
          );
          if (decision.kind === 'reaggro') {
            // Also no clear: a re-aggro only happens because somebody came
            // back into range, and the rows banked during the walk home are
            // theirs. The reset already emptied the ledger on the way out.
            //
            // The proximity scan decides *that* the walk home breaks off; a
            // live window still decides who the enemy turns on, the same way
            // it beats proximity out of `idle`. Without this, the walk home is
            // the one acquisition a taunt does not win.
            const forced = _forcedTargetDecision(ctx, e);
            ctx.db.enemy.enemyId.update({
              ...e,
              posX: decision.posX,
              posY: decision.posY,
              currentHp: decision.currentHp,
              aggroState: { tag: 'chasing' },
              targetCharacterId:
                forced.kind === 'force'
                  ? forced.characterId
                  : decision.target.characterId,
            });
          } else if (decision.kind === 'arrived') {
            // Home, whole, and fighting nobody: this is where the ledger goes
            // empty. Entering `resetting` cleared what the last fight banked,
            // but hits that landed during the walk built it up again, and
            // leaving those rows on an idle enemy would both hand the next
            // fight to whoever last poked it and show standings in the meter
            // for an enemy that is not in a fight at all.
            _clearThreat(ctx, e.enemyId);
            ctx.db.enemy.enemyId.update({
              ...e,
              posX: decision.posX,
              posY: decision.posY,
              currentHp: decision.currentHp,
              aggroState: { tag: 'idle' },
              targetCharacterId: undefined,
            });
          } else {
            ctx.db.enemy.enemyId.update({
              ...e,
              posX: decision.posX,
              posY: decision.posY,
              currentHp: decision.currentHp,
            });
          }
        }
      }
    }),
  ),
);

/**
 * respawnEnemy — fired once 15 s after an enemy dies.
 * Restores the enemy to full HP at its spawn position.
 */
export const respawnEnemy = db.reducer(
  { scheduleRow: enemyRespawnRow },
  (ctx, args: any) => {
    const { enemyId } = args.scheduleRow;
    const e = ctx.db.enemy.enemyId.find(enemyId);
    if (!e || e.alive) return;
    ctx.db.enemy.enemyId.update({
      ...e,
      currentHp: e.maxHp,
      alive: true,
      posX: e.spawnX,
      posY: e.spawnY,
      lastAttackAt: undefined,
      lastBasicAttackAt: undefined,
      aggroState: { tag: 'idle' },
      targetCharacterId: undefined,
      lastSeenTargetAt: undefined,
      castStartedAt: undefined,
      // A respawn is a fresh enemy, so it owes nobody a window. `enemyTick`
      // skips the dead, so its expiry sweep never reaches these two columns
      // while the enemy is down — clearing them here is what keeps a window
      // from surviving the death that ended the fight. Today the 15 s respawn
      // already outlasts the 3 s window, but those are two unrelated config
      // knobs, not a guarantee.
      forcedTargetCharacterId: undefined,
      forcedTargetUntil: undefined,
    });
  },
);
