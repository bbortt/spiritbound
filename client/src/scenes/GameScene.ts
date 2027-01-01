// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import Phaser from 'phaser';
import type { Identity } from 'spacetimedb';
import {
  connect,
  callReducer,
  type DbConnection,
  type TokenStore,
} from '../db';
import { anonymousTokenStore, TOKEN_STORE_KEY } from '../auth/tokenStore';
import { reportConnectionRefused } from '../auth/session';
import type {
  Character,
  PersonalSpirit,
  Enemy,
  CardDefinition,
  CardDrop,
  CardInstance,
  EquippedCard,
  ItemDefinition,
  ItemDrop,
  ItemInstance,
  EquippedItem,
  Zone,
} from '../db';
import type { PrologueSceneData } from './PrologueScene';
import { CollectionPanel } from '../ui/CollectionPanel';
import { InventoryPanel } from '../ui/InventoryPanel';
import { CharacterSheet } from '../ui/CharacterSheet';
import { HintNotes } from '../ui/HintNotes';
import { computeEffectiveStats, wardSources } from '../effectiveStats';
import { equippedPassives } from '../passiveSlots';
import { xpProgress } from '../levelCurve';
import { enemyLevelColor } from '../enemyLevelBand';
import { shapeHitsCircle } from '../castGeometry';
import { basicAttackGeometry, findMainHandDef } from '../weaponGeometry';
import { Aim, cancelAims } from '../aim';
import {
  ATTACK_DEPTH,
  ENEMY_WARNING_DEPTH,
  REACH_MS,
  TERRAIN_DEPTH,
  impactDelayMs,
} from '../castEffects';
import {
  playCastEffect,
  showHitFlash,
  showOutline,
  strokeArea,
} from '../castEffectView';
import { HeldHits } from '../heldHits';
import { buildCastDescriptors, type CastDescriptor } from '../castSlots';
import { INVENTORY_CONFIG, hasRoomForOne } from '../bagRows';
import { realizes, SwTraceables } from '../../../src/clew/traceables/clew';
import { computeHandSlots } from '../handSlots';
import type { DamageSchool } from '../generated/types';
import { ownItems } from '../ownItems';
import { askOnce, dropKey, nearestDrop, type Drop } from '../pickup';
import {
  DollOutfit,
  DollSheetCache,
  actionAnim,
  dollPose,
  dollStack,
  facingOf,
  stepToward,
  wornItems,
  type DollAction,
  type DollManifest,
  type DollSheet,
  type DollState,
  type Facing,
  type WalkStep,
  type WornItem,
} from '../playerDoll';
import { nextTutorialHint, type HintTrigger } from '../tutorialHints';
import {
  classifyKillXp,
  crossedZoneMastery,
  killXpLabel,
  type KillXpDisplay,
} from '../zoneMastery';
import {
  buildEntryZone,
  isSolid,
  MAP_W,
  MAP_H,
  SRC_TILE,
  TILE_SIZE,
  WORLD_W,
  WORLD_H,
} from '../entryZone';
import {
  WORLD_VERTICAL_SCALE,
  cursorToWorld,
  layOnGround,
  standOnGround,
  worldToRender,
} from '../worldView';

// ── Tilemap constants ─────────────────────────────────────────────────────────
// Map layout, terrain and tile indices live in ../entryZone; this scene only
// renders them and reads terrain back for collision.

const PLAYER_R = 20;
const OTHER_R = 18;
const ENEMY_R = 24;

const MOVE_SPEED = 180; // px/second

const STOP_RADIUS = 60;

// Enemy position smoothing: server ticks every 500ms, so this interpolation
// speed just needs to comfortably out-pace the enemy's fastest server speed
// (chase, 110 px/s) to avoid visibly lagging behind between ticks.
const ENEMY_LERP_SPEED = 140; // px/second

// Card slot dimensions
const CARD_SW = 52;
const CARD_SH = 72;
const CARD_GAP = 6;

// Spirit anchor
const SPIRIT_X = 360;
const SPIRIT_Y = 360;
const SPIRIT_PROX_R = 100;
const DROP_PICKUP_R = 80;

const DROP_COLORS: Record<string, number> = {
  Common: 0xcccccc,
  Uncommon: 0x44cc44,
  Rare: 0x4488ff,
  Epic: 0xaa44ff,
  Legendary: 0xffcc00,
};

// Item drops only seed common-rarity gear for now — flat warm-orange glow.
// Rarer items get brighter colours once higher-rarity drops exist.
const ITEM_DROP_COLOR = 0xff8c1a;

function _rarityTag(tag: unknown): string {
  return String((tag as any)?.tag ?? tag).match(/^(\w+)/)?.[1] ?? 'Common';
}

// Basic attack (right-click); its shape and reach come from the equipped weapon
const ATTACK_COOLDOWN = 500;

// ── Map layout ────────────────────────────────────────────────────────────────

const ZONE = buildEntryZone();
const TILE_TEX = 'mountains';
/** The tileset art is 32 px; the world runs on 48 px tiles. */
const TILE_SCALE = TILE_SIZE / SRC_TILE;

// ── Player doll ───────────────────────────────────────────────────────────────

const DOLL_MANIFEST = 'doll-manifest';
const DOLL_DIR = 'paperdoll/';
/** The only body until character creation offers a choice. */
const DOLL_BODY = 'male';
const DOLL_FIRST_FACING = facingOf(0, 1);
/** Puts the feet, 30 px below the middle of a cell, on the ground position. */
const DOLL_Y = -30 * TILE_SCALE;
/** The cell's top edge; float text clears this instead of the circle's rim. */
const DOLL_TOP = DOLL_Y - 32 * TILE_SCALE;

// ── One dressed character ───────────────────────────────────────────────────

/** What a figure keeps between frames: the local player owns one of these. */
interface DollFigure {
  container: Phaser.GameObjects.Container;
  /** The circle drawn in its place while no body sheet can be. */
  fallback: Phaser.GameObjects.Graphics;
  outfit: DollOutfit;
  worn: WornItem[];
  stack: DollSheet[];
  /** The stack changed, or a sheet arrived: rebuild the sprites. */
  stale: boolean;
  bodyDrawn: boolean;
  facing: Facing;
  /** When the character died, or null while it lives. */
  diedAt: number | null;
}

interface OtherPlayer extends DollFigure {
  characterId: bigint;
  /**
   * Whose life this figure draws. A respawn is a brand-new `characterId`, so
   * the previous life's corpse is only reachable through this.
   */
  accountIdentity: Character['accountIdentity'];
  x: number;
  y: number;
  /** Where the server's move row says the character is going. */
  targetX: number;
  targetY: number;
  /** Wall-clock ms when that destination was set. */
  targetAt: number;
  /** Wall-clock ms when this figure was last advanced. */
  frameAt: number;
}

// ── Enemy graphics data (client side, mirrors DB row) ─────────────────────────

type EnemyGfx = {
  enemyId: bigint;
  level: number;
  x: number;
  y: number;
  serverX: number;
  serverY: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  bodyGfx: Phaser.GameObjects.Graphics;
  hpBarGfx: Phaser.GameObjects.Graphics;
  levelLabel: Phaser.GameObjects.Text;
  castCircleGfx: Phaser.GameObjects.Graphics;
  castBarGfx: Phaser.GameObjects.Graphics;
  aggroIndicatorGfx: Phaser.GameObjects.Graphics;
  aggroState: 'Idle' | 'Chasing' | 'Casting' | 'Cooldown' | 'Resetting';
  castStartedAtMs: number | null;
  castDurationMs: number;
  castRadius: number;
  hits: HeldHits;
};

// ── CastController ─────────────────────────────────────────────────────────────

type CastCfg = {
  key: string;
  range: number;
  halfAngle: number;
  indicatorColor: number;
  cooldown: number;
  mpCost: number;
  slotX: number;
  slotY: number;
  getPlayerPos: () => { x: number; y: number };
  isAlive: () => boolean;
  hasMp: () => boolean;
  onFire: (nx: number, ny: number) => void;
};

class CastController {
  private readonly aim = new Aim();
  private cooldownEnd = 0;
  private flashEnd = 0;
  private readonly scene: Phaser.Scene;
  private readonly cfg: CastCfg;
  private readonly indicatorGfx: Phaser.GameObjects.Graphics;
  private readonly overlayGfx: Phaser.GameObjects.Graphics;
  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (this.cfg.isAlive()) this.aim.press(event.repeat);
  };
  private readonly onKeyUp = () => {
    if (!this.aim.release()) return;
    this.indicatorGfx.clear();
    this._tryFire();
  };
  private readonly onEsc = () => {
    this.cancel();
  };

  constructor(scene: Phaser.Scene, cfg: CastCfg) {
    this.scene = scene;
    this.cfg = cfg;
    this.indicatorGfx = scene.add.graphics().setDepth(4);
    layOnGround(this.indicatorGfx, 0, 0);
    this.overlayGfx = scene.add.graphics().setScrollFactor(0).setDepth(12);
    this._bindKeys();
  }

  /** True if there was an aim to cancel. */
  cancel(): boolean {
    this.indicatorGfx.clear();
    return this.aim.cancel();
  }

  /** Unbind the keys and drop the graphics; the set is rebuilt when the hand changes. */
  destroy() {
    const kb = this.scene.input.keyboard!;
    kb.off(`keydown-${this.cfg.key}`, this.onKeyDown);
    kb.off(`keyup-${this.cfg.key}`, this.onKeyUp);
    kb.off('keydown-ESC', this.onEsc);
    this.indicatorGfx.destroy();
    this.overlayGfx.destroy();
  }

  update() {
    const now = this.scene.time.now;
    const { slotX: sx, slotY: sy, cooldown } = this.cfg;

    if (this.aim.active) {
      const { x, y } = this.cfg.getPlayerPos();
      const cursor = this._cursor();
      const dx = cursor.x - x;
      const dy = cursor.y - y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const nx = dist > 0 ? dx / dist : 1;
      const ny = dist > 0 ? dy / dist : 0;

      this.indicatorGfx.clear();
      this.indicatorGfx.lineStyle(1.5, this.cfg.indicatorColor, 0.85);
      strokeArea(
        this.indicatorGfx,
        x,
        y,
        Math.atan2(ny, nx),
        this.cfg.range,
        this.cfg.halfAngle,
      );
    }

    this.overlayGfx.clear();

    if (now < this.cooldownEnd) {
      const fraction = (this.cooldownEnd - now) / cooldown;
      this.overlayGfx.fillStyle(0x000000, 0.55);
      this.overlayGfx.fillRect(sx, sy, CARD_SW, CARD_SH * fraction);
    }

    if (now < this.flashEnd) {
      const t = (this.flashEnd - now) / 300;
      this.overlayGfx.fillStyle(0xff0000, 0.55 * t);
      this.overlayGfx.fillRect(sx, sy, CARD_SW, CARD_SH);
    }
  }

  private _cursor() {
    const { cameras, input } = this.scene;
    return cursorToWorld(cameras.main, input.activePointer);
  }

  private _bindKeys() {
    const kb = this.scene.input.keyboard!;

    kb.on(`keydown-${this.cfg.key}`, this.onKeyDown);
    kb.on(`keyup-${this.cfg.key}`, this.onKeyUp);
    kb.on('keydown-ESC', this.onEsc);
  }

  private _tryFire() {
    const now = this.scene.time.now;
    if (now < this.cooldownEnd || !this.cfg.hasMp()) {
      this.flashEnd = now + 300;
      return;
    }
    const cursor = this._cursor();
    const { x, y } = this.cfg.getPlayerPos();
    const dx = cursor.x - x;
    const dy = cursor.y - y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist === 0) return;
    this.cooldownEnd = now + this.cfg.cooldown;
    this.cfg.onFire(dx / dist, dy / dist);
  }
}

// ── GameScene ─────────────────────────────────────────────────────────────────

/** A character the cast's shape reached, and where it was drawn. */
interface HealTarget {
  characterId: bigint;
  x: number;
  y: number;
}

export class GameScene extends Phaser.Scene {
  private conn!: DbConnection;
  private localCharacter: Character | null = null;
  /** MP spent by casts the subscribed character row has not answered yet. */
  private mpSpentPending = 0;
  private localSpirit: PersonalSpirit | null = null;
  private otherPlayers = new Map<bigint, OtherPlayer>();

  private targetX = 0;
  private targetY = 0;

  /** Drawn at the projection of `playerPos`; never read a position off it. */
  private player!: Phaser.GameObjects.Container;
  /** Where the local character is, in world space. */
  private playerPos = { x: 0, y: 0 };
  /** Both stay undefined while the manifest is missing; the doll is skipped. */
  private dollManifest?: DollManifest;
  private dollSheets?: DollSheetCache;
  /** The local player's figure; every other player keeps one of the same shape. */
  private localDoll!: DollFigure;
  private dollAction: DollAction | null = null;
  private moveLine!: Phaser.GameObjects.Graphics;
  private facingLine!: Phaser.GameObjects.Graphics;

  // DB-synced enemy graphics
  private dbEnemies = new Map<bigint, EnemyGfx>();

  private lastAttackTime = 0;

  // One controller per occupied active hand slot, keyed by slot index. `sig`
  // lets a rebuild keep a slot's controller (and its running cooldown) when
  // nothing about it changed.
  private casts = new Map<
    number,
    { sig: string; desc: CastDescriptor; ctrl: CastController }
  >();
  private slot1X = 0;
  private slot1Y = 0;
  private slotArt!: Phaser.GameObjects.Graphics;
  private slotLabels: Phaser.GameObjects.Text[] = [];
  private passiveLabels: Phaser.GameObjects.Text[] = [];

  private hudBars!: Phaser.GameObjects.Graphics;
  private hpText!: Phaser.GameObjects.Text;
  private mpText!: Phaser.GameObjects.Text;
  private levelText!: Phaser.GameObjects.Text;
  private spiritLevelText!: Phaser.GameObjects.Text;
  private marksText!: Phaser.GameObjects.Text;
  private xpBarGfx!: Phaser.GameObjects.Graphics;
  private xpBarText!: Phaser.GameObjects.Text;

  // Death overlay
  private isDead = false;
  private deathOverlay!: Phaser.GameObjects.Graphics;
  private deathSummaryText: Phaser.GameObjects.Text | null = null;

  // Zones — the local character's row carries the level ceiling the XP text
  // and the mastery message both read. `masteredShownFor` is deliberately
  // client-side and per-character: the crossing it guards can only happen
  // once per character anyway, so nothing needs persisting.
  private _zones = new Map<number, Zone>();
  private masteredShownFor = new Set<bigint>();

  // Card lifecycle
  private collectionPanel!: CollectionPanel;
  private spiritPanel!: CollectionPanel;
  private inventoryPanel!: InventoryPanel;
  private characterSheet!: CharacterSheet;
  private _cardDefs = new Map<number, CardDefinition>();
  private _itemDefs = new Map<bigint, ItemDefinition>();
  private localItemInst = new Map<bigint, ItemInstance>();
  private localEquippedItem = new Map<bigint, EquippedItem>(); // key = equippedItemId
  private localCardInst = new Map<bigint, CardInstance>();
  private localEquipped = new Map<bigint, EquippedCard>(); // key = equippedCardId
  private worldDrops = new Map<
    bigint,
    {
      /** Built once: `_nearestDrop` runs every frame and must not allocate. */
      drop: Drop;
      dropRow: CardDrop;
      gfx: Phaser.GameObjects.Graphics;
      label: Phaser.GameObjects.Text;
    }
  >();
  private worldItemDrops = new Map<
    bigint,
    {
      /** Built once: `_nearestDrop` runs every frame and must not allocate. */
      drop: Drop;
      dropRow: ItemDrop;
      gfx: Phaser.GameObjects.Graphics;
      label: Phaser.GameObjects.Text;
    }
  >();
  /**
   * Drops asked for and not yet answered, by dropKey. Cleared when the server
   * refuses and when the drop's row goes, so it never outlives the drop.
   */
  private readonly pendingPickups = new Set<string>();
  private spiritGfx!: Phaser.GameObjects.Graphics;
  private spiritLabel!: Phaser.GameObjects.Text;
  private nearSpirit = false;
  private deathText!: Phaser.GameObjects.Text;
  private returnBtn!: Phaser.GameObjects.Text;

  constructor() {
    super({ key: 'GameScene' });
  }

  preload() {
    this.load.image(TILE_TEX, 'tiles/mountains-v6.png');
    this.load.json(DOLL_MANIFEST, `${DOLL_DIR}manifest.json`);
  }

  create() {
    // ── Tilemap ────────────────────────────────────────────────────────────────
    // Two layers: an opaque ground layer, and an overlay for the pieces that
    // need what is underneath to show through (the cliff's scree fringe, the
    // trail's ragged edges, boulders).
    this._createTileLayer(ZONE.ground, -3);
    this._createTileLayer(ZONE.overlay, TERRAIN_DEPTH);
    const mapEnd = worldToRender(WORLD_W, WORLD_H);
    this.cameras.main.setBounds(0, 0, mapEnd.x, mapEnd.y);

    // ── Local player ──────────────────────────────────────────────────────────
    this.player = this.add.container();
    this._setupDoll();
    this.cameras.main.startFollow(this.player);

    // ── Move line & facing indicator ──────────────────────────────────────────
    this.moveLine = this.add.graphics().setDepth(0);
    this.facingLine = this.add.graphics().setDepth(2);
    layOnGround(this.moveLine, 0, 0);
    layOnGround(this.facingLine, 0, 0);

    // ── HUD (must run before _rebuildCasts so slot1X/Y are set) ──────────────
    this._createHud();
    this.hintNotes = new HintNotes(this.game.canvas);

    // ── Death overlay (hidden by default) ────────────────────────────────────
    this._createDeathOverlay();

    // ── Cast controllers ──────────────────────────────────────────────────────
    this._rebuildCasts();

    // ── Input ─────────────────────────────────────────────────────────────────
    this._setupInput();

    // ── SpacetimeDB ───────────────────────────────────────────────────────────
    this.conn = connect(
      this._tokenStore(),
      (conn) => {
        // The row cache, not this.localCharacter: the SDK emits `applied` before
        // it dispatches the insert callbacks, so _onCharInsert has not run yet
        // and the field is still null even when this account has a live life.
        const mine = this._ownCharacters(conn);
        if (mine.some((row) => row.alive)) return;
        // "Before the first life" means no character has ever existed — a dead
        // one means this account is reloading into a respawn, not a prologue.
        if (mine.length === 0 && this._prologueUnseen(conn)) {
          // Launched instead of, not alongside, startLife: the recitation must
          // not play over a live character standing in the tutorial zone.
          // Both flags: KeyboardPlugin.isActive() never consults
          // InputPlugin.enabled, so the panel keys (and the ESC that closes a
          // panel, which would finish the recitation) stay live without this.
          this.input.enabled = false;
          if (this.input.keyboard) this.input.keyboard.enabled = false;
          this.scene.launch('Prologue', {
            onDone: () => {
              this.input.enabled = true;
              if (this.input.keyboard) this.input.keyboard.enabled = true;
              callReducer('markPrologueSeen', () =>
                conn.reducers.markPrologueSeen({}),
              );
              this._startFirstLife(conn);
            },
          } satisfies PrologueSceneData);
          return;
        }
        this._startFirstLife(conn);
      },
      // A refused connection is the gate saying “not one of ours”, and it
      // arrives as a bare disconnect. Without this the player stares at an
      // empty world.
      reportConnectionRefused,
    );

    this.conn.db.character.onInsert((_ctx, row) => this._onCharInsert(row));
    this.conn.db.character.onUpdate?.((_ctx, old, row) =>
      this._onCharUpdate(old, row),
    );
    this.conn.db.character.onDelete((_ctx, row) => this._onCharDelete(row));
    this.conn.db.personalSpirit.onInsert((_ctx, row) => this._onSpiritRow(row));
    this.conn.db.personalSpirit.onUpdate?.((_ctx, _old, row) =>
      this._onSpiritRow(row),
    );
    this.conn.db.enemy.onInsert((_ctx, row) => this._onEnemyInsert(row));
    this.conn.db.enemy.onUpdate?.((_ctx, old, row) =>
      this._onEnemyUpdate(old, row),
    );
    this.conn.db.enemy.onDelete((_ctx, row) => this._onEnemyDelete(row));
    this.conn.db.cardDefinition.onInsert((_ctx, row) =>
      this._onCardDefRow(row),
    );
    this.conn.db.cardDefinition.onUpdate?.((_ctx, _old, row) =>
      this._onCardDefRow(row),
    );
    this.conn.db.zone.onInsert((_ctx, row) => this._zones.set(row.zoneId, row));
    this.conn.db.zone.onUpdate?.((_ctx, _old, row) =>
      this._zones.set(row.zoneId, row),
    );

    this.conn.db.cardDrop.onInsert((_ctx, row) => this._onDropInsert(row));
    this.conn.db.cardDrop.onDelete((_ctx, row) => this._onDropDelete(row));

    this.conn.db.itemDefinition.onInsert((_ctx, row) =>
      this._onItemDefRow(row),
    );
    this.conn.db.itemDefinition.onUpdate?.((_ctx, _old, row) =>
      this._onItemDefRow(row),
    );
    this.conn.db.itemDrop.onInsert((_ctx, row) => this._onItemDropInsert(row));
    this.conn.db.itemDrop.onDelete((_ctx, row) => this._onItemDropDelete(row));

    this.conn.db.cardInstance.onInsert((_ctx, row) => {
      if (!this._isLocal(row.ownerIdentity)) return;
      this.localCardInst.set(row.cardInstanceId, row);
      this.collectionPanel.onCardInsert(row);
      this.spiritPanel.onCardInsert(row);
      this._rebuildCasts();
    });
    this.conn.db.cardInstance.onUpdate?.((_ctx, old, row) => {
      if (!this._isLocal(row.ownerIdentity)) return;
      this.localCardInst.set(row.cardInstanceId, row);
      this.collectionPanel.onCardUpdate(old, row);
      this.spiritPanel.onCardUpdate(old, row);
      this._rebuildCasts();
    });
    this.conn.db.cardInstance.onDelete((_ctx, row) => {
      this.localCardInst.delete(row.cardInstanceId);
      this.collectionPanel.onCardDelete(row);
      this.spiritPanel.onCardDelete(row);
      this._rebuildCasts();
    });

    this.conn.db.equippedCard.onInsert((_ctx, row) => {
      this.localEquipped.set(row.equippedCardId, row);
      this.collectionPanel.onEquippedInsert(row);
      this.spiritPanel.onEquippedInsert(row);
      this._rebuildCasts();
    });
    this.conn.db.equippedCard.onDelete((_ctx, row) => {
      this.localEquipped.delete(row.equippedCardId);
      this.collectionPanel.onEquippedDelete(row);
      this.spiritPanel.onEquippedDelete(row);
      this._rebuildCasts();
    });

    // ── CollectionPanel / SpiritPanel ─────────────────────────────────────────
    this.collectionPanel = new CollectionPanel({ mode: 'collection' });
    this.spiritPanel = new CollectionPanel({ mode: 'spirit' });
    this.collectionPanel.onAction = (action, payload) =>
      this._onPanelAction(action, payload);
    this.spiritPanel.onAction = (action, payload) =>
      this._onPanelAction(action, payload);

    // ── InventoryPanel / CharacterSheet ────────────────────────────────────────
    this.inventoryPanel = new InventoryPanel();
    this.characterSheet = new CharacterSheet();
    this.inventoryPanel.onAction = (action, payload) =>
      this._onPanelAction(action, payload);
    this.characterSheet.onAction = (action, payload) =>
      this._onPanelAction(action, payload);

    this.conn.db.itemInstance.onInsert((_ctx, row) => {
      this._invalidateDoll(row.ownerCharacterId);
      if (row.ownerCharacterId !== this.localCharacter?.characterId) return;
      this.localItemInst.set(row.itemInstanceId, row);
      this.inventoryPanel.onInstanceInsert(row);
      this.characterSheet.onInstanceInsert(row);
    });
    this.conn.db.itemInstance.onDelete((_ctx, row) => {
      this._invalidateDoll(row.ownerCharacterId);
      this.localItemInst.delete(row.itemInstanceId);
      this.inventoryPanel.onInstanceDelete(row);
      this.characterSheet.onInstanceDelete(row);
    });

    this.conn.db.equippedItem.onInsert((_ctx, row) => {
      this._invalidateDoll(row.characterId);
      if (row.characterId !== this.localCharacter?.characterId) return;
      this.localEquippedItem.set(row.equippedItemId, row);
      this.inventoryPanel.onEquippedInsert(row);
      this.characterSheet.onEquippedInsert(row);
    });
    this.conn.db.equippedItem.onDelete((_ctx, row) => {
      this._invalidateDoll(row.characterId);
      this.localEquippedItem.delete(row.equippedItemId);
      this.inventoryPanel.onEquippedDelete(row);
      this.characterSheet.onEquippedDelete(row);
    });

    // ── Spirit ─────────────────────────────────────────────────────────────────
    this.spiritGfx = this.add.graphics().setDepth(0.8);
    this.spiritGfx.fillStyle(0xffd700, 0.25);
    this.spiritGfx.fillCircle(SPIRIT_X, SPIRIT_Y, 22);
    this.spiritGfx.lineStyle(2, 0xffd700, 0.9);
    this.spiritGfx.strokeCircle(SPIRIT_X, SPIRIT_Y, 22);
    layOnGround(this.spiritGfx, 0, 0);
    this.tweens.add({
      targets: this.spiritGfx,
      alpha: { from: 0.6, to: 1.0 },
      duration: 1200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    const spiritAt = worldToRender(SPIRIT_X, SPIRIT_Y);
    this.spiritLabel = this.add
      .text(spiritAt.x, spiritAt.y - 34, 'Press E — Spirit', {
        fontSize: '11px',
        color: '#ffd700',
        fontFamily: 'monospace',
      })
      .setOrigin(0.5)
      .setDepth(3)
      .setVisible(false);
  }

  // ── Player doll ──────────────────────────────────────────────────────────────

  private _setupDoll() {
    // The circle the doll replaced, kept for the case where no doll can be
    // drawn: a missing manifest, or art that never arrives, must not leave
    // the local player invisible.
    const fallback = this.add.graphics();
    fallback.fillStyle(0x4fc3f7, 1);
    fallback.fillCircle(0, 0, PLAYER_R);
    this.localDoll = {
      container: this.player,
      fallback,
      outfit: new DollOutfit(),
      worn: [],
      stack: [],
      stale: false,
      bodyDrawn: false,
      facing: DOLL_FIRST_FACING,
      diedAt: null,
    };

    const manifest = this.cache.json.get(DOLL_MANIFEST) as
      DollManifest | undefined;
    if (!manifest?.bodies?.[DOLL_BODY]) {
      console.error(
        `[doll] ${DOLL_DIR}manifest.json is missing or has no ` +
          `${DOLL_BODY} body; drawing the fallback circle`,
      );
      return;
    }
    this.dollManifest = manifest;

    const sheets = new DollSheetCache(({ file, cell }) => {
      this.load.spritesheet(DOLL_DIR + file, DOLL_DIR + file, {
        frameWidth: cell,
        frameHeight: cell,
      });
      this.load.start();
    });
    this.dollSheets = sheets;
    this.load.on('filecomplete', (key: string) => {
      if (!key.startsWith(DOLL_DIR)) return;
      sheets.markLoaded(key.slice(DOLL_DIR.length));
      this.localDoll.stale = true;
      for (const other of this.otherPlayers.values()) other.stale = true;
    });
    this.load.on('loaderror', ({ key }: { key: string }) => {
      if (key.startsWith(DOLL_DIR))
        console.error(`[doll] ${key} did not load; drawing without it`);
    });
    // The base layers, so that a new life has a body to show at once.
    sheets.ready(dollStack([], DOLL_BODY, manifest));
  }

  private _wornItems(characterId: bigint): WornItem[] {
    const { equippedItem, itemInstance, itemDefinition } = this.conn.db;
    return wornItems(characterId, equippedItem.iter(), (itemInstanceId) => {
      const inst = itemInstance.itemInstanceId.find(itemInstanceId);
      return inst
        ? itemDefinition.itemDefId.find(inst.itemDefId)?.slug
        : undefined;
    });
  }

  /** The rows changed for one character; its figure redraws from them. */
  private _invalidateDoll(characterId: bigint) {
    if (characterId === this.localCharacter?.characterId) {
      this.localDoll.outfit.invalidate();
      return;
    }
    this.otherPlayers.get(characterId)?.outfit.invalidate();
  }

  /** Item definitions are shared, so any of them can change any outfit. */
  private _invalidateAllDolls() {
    this.localDoll.outfit.invalidate();
    for (const other of this.otherPlayers.values()) other.outfit.invalidate();
  }

  private _updateDoll(moving: DollState['moving']) {
    const { characterId, alive } = this.localCharacter!;
    this._paintDoll(this.localDoll, {
      characterId,
      alive,
      moving,
      action: this.dollAction,
    });
  }

  /**
   * One figure's frame: rebuild its layers when the outfit or a sheet moved,
   * then pose every layer from the same row and frame. The local player and
   * every other player are drawn here, so there is one dressing path.
   */
  private _paintDoll(
    fig: DollFigure,
    state: {
      characterId: bigint;
      alive: boolean;
      moving: DollState['moving'];
      action: DollAction | null;
    },
  ) {
    const { dollManifest, dollSheets } = this;
    if (dollManifest && dollSheets) {
      const { characterId, alive, moving, action } = state;
      // A figure whose first paint happens after death would otherwise never
      // get a body at all: `refresh` refuses to dress a corpse, an empty stack
      // draws nothing, and the grey circle stands in for the rest of the
      // session. Building the base body once, corpse or not, lets the pose
      // below fall back to the fallen frame.
      const worn = fig.outfit.refresh(alive || fig.stack.length === 0, () =>
        this._wornItems(characterId),
      );
      if (worn) {
        fig.worn = worn;
        const stack = dollStack(worn, DOLL_BODY, dollManifest);
        // Sheets are shared manifest objects, so identity is enough to tell a
        // rebuild that would change nothing from one that would.
        const changed =
          stack.length !== fig.stack.length ||
          stack.some((sheet, i) => sheet !== fig.stack[i]);
        if (changed) fig.stale = true;
        fig.stack = stack;
      }
      if (fig.stale) {
        fig.stale = false;
        fig.container.removeAll(true);
        const drawn = dollSheets.ready(fig.stack);
        fig.bodyDrawn = drawn.some(({ file }) => file.includes('/body.'));
        for (const { file } of drawn)
          fig.container.add(
            this.add.sprite(0, DOLL_Y, DOLL_DIR + file).setScale(TILE_SCALE),
          );
      }

      const { facing, row, col } = dollPose(
        {
          now: this.time.now,
          diedAt: fig.diedAt,
          action,
          moving,
          lastFacing: fig.facing,
        },
        dollManifest.anims,
      );
      fig.facing = facing;
      const frame = row * dollManifest.cols + col;
      for (const layer of fig.container.list)
        (layer as Phaser.GameObjects.Sprite).setFrame(frame);
    }

    // No body drawn: the circle keeps the player findable, even when a
    // stray item sheet did load without it.
    fig.fallback.setPosition(fig.container.x, fig.container.y);
    fig.fallback.setDepth(fig.container.depth);
    fig.fallback.setVisible(!fig.bodyDrawn);
  }

  private _playDollAction(school: DamageSchool['tag'], nx: number, ny: number) {
    const manifest = this.dollManifest;
    if (!manifest) return;
    const mainHand = this.localDoll.worn.find(
      (item) => item.slot === 'MainHand',
    );
    this.dollAction = {
      anim: actionAnim(school, mainHand?.slug, DOLL_BODY, manifest),
      facing: facingOf(nx, ny),
      startedAt: this.time.now,
    };
  }

  // ── Tilemap helpers ───────────────────────────────────────────────────────────

  /** Render one grid of tileset indices (EMPTY leaves the cell blank). */
  private _createTileLayer(data: number[][], depth: number) {
    const map = this.make.tilemap({
      data,
      tileWidth: SRC_TILE,
      tileHeight: SRC_TILE,
    });
    const tileset = map.addTilesetImage(
      TILE_TEX,
      TILE_TEX,
      SRC_TILE,
      SRC_TILE,
    )!;
    map
      .createLayer(0, tileset, 0, 0)!
      .setScale(TILE_SCALE, TILE_SCALE * WORLD_VERTICAL_SCALE)
      .setDepth(depth);
  }

  update(_time: number, delta: number) {
    if (!this.localCharacter) return;

    let moving: DollState['moving'] = null;
    if (this.localCharacter.alive) {
      // ── Move ────────────────────────────────────────────────────────────────
      {
        const step = stepToward(
          this.playerPos,
          { x: this.targetX, y: this.targetY },
          MOVE_SPEED,
          delta,
        );
        this._placePlayer(step.x, step.y);
        moving = step.moving;
      }

      const mdx = this.targetX - this.playerPos.x;
      const mdy = this.targetY - this.playerPos.y;
      this.moveLine.clear();
      if (mdx * mdx + mdy * mdy > 25) {
        this._drawDottedLine(
          this.moveLine,
          this.playerPos.x,
          this.playerPos.y,
          this.targetX,
          this.targetY,
        );
      }

      const cursor = cursorToWorld(this.cameras.main, this.input.activePointer);
      const angle = Phaser.Math.Angle.Between(
        this.playerPos.x,
        this.playerPos.y,
        cursor.x,
        cursor.y,
      );
      this.facingLine.clear();
      this.facingLine.fillStyle(0xffffff, 0.9);
      this.facingLine.fillCircle(
        this.playerPos.x + Math.cos(angle) * PLAYER_R,
        this.playerPos.y + Math.sin(angle) * PLAYER_R,
        4,
      );
    }

    this._updateDoll(moving);
    this._updateOtherPlayers();
    this._updateHud();
    for (const { ctrl } of this.casts.values()) ctrl.update();
    this._updateEnemyMovement(delta);
    this._updateCastTelegraphs();
    this._updateProximity();
  }

  private _placePlayer(x: number, y: number) {
    this.playerPos = { x, y };
    standOnGround(this.player, x, y);
  }

  // ── Identity ─────────────────────────────────────────────────────────────────

  private _isLocal(id: Identity): boolean {
    return !!this.conn.identity?.isEqual(id);
  }

  // ── Prologue gate ────────────────────────────────────────────────────────────

  /**
   * Missing identity or missing row both mean "don't show it": a prologue the
   * server cannot be told about would replay on every connect.
   */
  private _prologueUnseen(conn: DbConnection): boolean {
    const id = conn.identity;
    if (!id) return false;
    return (
      conn.db.accountProgress.accountIdentity.find(id)?.prologueSeen === false
    );
  }

  private _ownCharacters(conn: DbConnection): Character[] {
    const id = conn.identity;
    if (!id) return [];
    return [...conn.db.character.iter()].filter((row) =>
      row.accountIdentity.isEqual(id),
    );
  }

  private _startFirstLife(conn: DbConnection): void {
    callReducer('startLife', () =>
      conn.reducers.startLife({ spiritName: 'your spirit' }),
    );
  }

  // ── Effective stats (race base + equipped gear; see effectiveStats.ts) ────────

  private _localPassives() {
    return equippedPassives(
      this.localCharacter?.characterId ?? 0n,
      this.localEquipped.values(),
      (id) => this.localCardInst.get(id)?.cardDefId,
      (id) => this._cardDefs.get(id),
    );
  }

  /** maxHp/maxMp no longer scale with character level — they come from race base, gear and wards. */
  private _localMaxResources(): { maxHp: number; maxMp: number } {
    const defs: ItemDefinition[] = [];
    for (const eq of this.localEquippedItem.values()) {
      const inst = this.localItemInst.get(eq.itemInstanceId);
      const def = inst ? this._itemDefs.get(inst.itemDefId) : null;
      if (def) defs.push(def);
    }
    const stats = computeEffectiveStats([
      ...defs,
      ...wardSources(this._localPassives().map((p) => p.def)),
    ]);
    return { maxHp: stats.maxHp, maxMp: stats.maxMp };
  }

  // ── Character table callbacks ─────────────────────────────────────────────────

  private _onCharInsert(row: Character) {
    if (!row.alive) return;
    if (this._isLocal(row.accountIdentity)) {
      this.localCharacter = row;
      this.mpSpentPending = 0;
      this.targetX = row.posX;
      this.targetY = row.posY;
      this._placePlayer(row.posX, row.posY);
      this._loadOwnItems(row.characterId);
      this.localDoll.outfit.invalidate();
      this.dollAction = null;
      this.localDoll.facing = DOLL_FIRST_FACING;
      this.localDoll.diedAt = null;
      if (this.isDead) this._hideDeathOverlay();
      this._updateHud();
      this.characterSheet?.setCharacter(row);
      this.inventoryPanel?.setCharacterLevel(row.level);
      this.collectionPanel?.setCharacterLevel(row.level);
      this.spiritPanel?.setCharacterLevel(row.level);
      this.inventoryPanel?.setBagSlots(row.bagSlots);
      this.inventoryPanel?.setMarks(row.marks);
      this._rebuildCasts();
    } else if (row.zoneId === (this.localCharacter?.zoneId ?? 1)) {
      this._dropDeadFigure(row.accountIdentity);
      this._addOtherPlayer(row);
    }
  }

  /**
   * Item rows may have arrived before the character they belong to, when the
   * callbacks could not tell whose they were.
   */
  private _loadOwnItems = realizes(
    SwTraceables.SW_082_THE_BAG_IS_FILLED_FROM_THE_ROW_CACHE_WHEN_THE_CHARACTER_ARRIVES,
    (characterId: bigint) => {
      const { instances, equipped } = ownItems(
        characterId,
        this.conn.db.itemInstance.iter(),
        this.conn.db.equippedItem.iter(),
      );
      this.localItemInst = new Map(instances.map((r) => [r.itemInstanceId, r]));
      this.localEquippedItem = new Map(
        equipped.map((r) => [r.equippedItemId, r]),
      );
      this.inventoryPanel?.reset(instances, equipped);
      this.characterSheet?.reset(instances, equipped);
    },
  );

  private _onCharUpdate(old: Character, row: Character) {
    if (this._isLocal(row.accountIdentity)) {
      const wasAlive = this.localCharacter?.alive;
      this.localCharacter = row;
      // This row is the server's answer on MP, so the debit note is settled.
      this.mpSpentPending = 0;

      if (row.alive && old.alive) {
        const hpLost = old.currentHp - row.currentHp;
        // Losing HP is not the same as being hit: equipping, replacing or
        // sacrificing a max-HP ward rescales current HP down, and the red
        // flash and damage number would call that an attack. Every real hit
        // stamps `lastCombatAt` on the row it lowers; a rescale never does.
        const wasStruck =
          (row.lastCombatAt?.microsSinceUnixEpoch ?? 0n) >
          (old.lastCombatAt?.microsSinceUnixEpoch ?? 0n);
        if (hpLost > 0 && wasStruck) this._showPlayerHitFeedback(hpLost);

        if (row.marks > old.marks) this._showMarksGained(row.marks - old.marks);

        // lastLevelUpAt is the server's official level-up signal; comparing
        // level numbers directly is equivalent (the server always bumps both
        // together) and sidesteps Timestamp equality checks.
        if (row.level > old.level) {
          this._triggerLevelUp(row.level);
          this._maybeShowZoneMastered(old.level, row);
          this._maybeShowHint('firstLevelUp');
        }
      }

      // Enemy level colours are relative to the player, so they restate
      // themselves whenever the player's own level moves.
      if (row.level !== old.level) this._refreshAllEnemyLevelLabels();

      if (!row.alive && wasAlive) {
        this.localDoll.diedAt = this.time.now;
        const survived = [...this.localCardInst.values()]
          .filter((ci) => ci.attuned)
          .map((ci) => this._cardDefs.get(ci.cardDefId)?.name ?? '?');
        const lost = [...this.localCardInst.values()]
          .filter((ci) => !ci.attuned)
          .map((ci) => this._cardDefs.get(ci.cardDefId)?.name ?? '?');
        this._showDeathOverlay(survived, lost);
        this._maybeShowHint('firstDeath');
      }

      if (row.alive) {
        const dx = row.posX - this.playerPos.x;
        const dy = row.posY - this.playerPos.y;
        if (dx * dx + dy * dy > 25) {
          this.targetX = row.posX;
          this.targetY = row.posY;
        }
      }
      this._updateHud();
      this.characterSheet?.setCharacter(row);
      this.inventoryPanel?.setCharacterLevel(row.level);
      this.collectionPanel?.setCharacterLevel(row.level);
      this.spiritPanel?.setCharacterLevel(row.level);
      this.inventoryPanel?.setBagSlots(row.bagSlots);
      this.inventoryPanel?.setMarks(row.marks);
    } else {
      const other = this.otherPlayers.get(row.characterId);
      if (!other) return;
      const now = performance.now();
      // Pay back what the frames that did not run owed toward the destination
      // being replaced, so several moves that arrived while no frames ran do
      // not collapse into one straight line to the last of them.
      this._advanceFigure(other, now);
      if (!row.alive && old.alive) {
        other.diedAt = this.time.now;
        // The corpse holds where this drew it: the destination is pinned to
        // the position it reached, so no later hitch walks a fallen body.
        other.targetX = other.x;
        other.targetY = other.y;
        other.targetAt = now;
        return;
      }
      if (other.diedAt !== null) return;
      other.targetX = row.posX;
      other.targetY = row.posY;
      other.targetAt = now;
    }
  }

  private _onCharDelete(row: Character) {
    if (this._isLocal(row.accountIdentity)) {
      this.localCharacter = null;
      this.mpSpentPending = 0;
      this._updateHud();
      this._rebuildCasts();
    } else {
      const other = this.otherPlayers.get(row.characterId);
      if (!other) return;
      other.container.destroy();
      other.fallback.destroy();
      this.otherPlayers.delete(row.characterId);
    }
  }

  private _addOtherPlayer(row: Character) {
    if (this.otherPlayers.has(row.characterId)) return;
    const now = performance.now();
    const container = this.add.container();
    standOnGround(container, row.posX, row.posY);
    // The grey circle stays, drawn only while no body sheet can be.
    const fallback = this.add.graphics();
    fallback.fillStyle(0x888888, 1);
    fallback.fillCircle(0, 0, OTHER_R);
    // The container already knows where this figure stands and how deep it is;
    // the circle needs the same, because the code that would copy them over only
    // runs from `update()`, which returns until this viewer's own character row
    // has landed. Until then the circle would sit at the map's origin, in view.
    fallback.setPosition(container.x, container.y);
    fallback.setDepth(container.depth);
    this.otherPlayers.set(row.characterId, {
      characterId: row.characterId,
      accountIdentity: row.accountIdentity,
      container,
      fallback,
      outfit: new DollOutfit(),
      worn: [],
      stack: [],
      stale: false,
      bodyDrawn: false,
      facing: DOLL_FIRST_FACING,
      x: row.posX,
      y: row.posY,
      targetX: row.posX,
      targetY: row.posY,
      targetAt: now,
      frameAt: now,
      diedAt: null,
    });
  }

  /**
   * Everyone else walks to the destination their move row stores, at the local
   * player's own speed, and is posed by the same code that poses the local one.
   */
  /**
   * Drop the figure a previous life of the same account left behind.
   *
   * Death only sets `alive: false`; `startLife` inserts a new row with a new
   * `characterId`, so nothing ever deletes the old one and `_onCharDelete`
   * never fires for a corpse. Without this the body stays on screen for the
   * rest of the session — one stack of sprites per death, re-posed every
   * frame — while a client that joins later sees none of them, because
   * `_onCharInsert` skips dead rows.
   */
  private _dropDeadFigure(accountIdentity: Character['accountIdentity']) {
    for (const other of this.otherPlayers.values()) {
      // Compared by value: a row carries its own deserialized `Identity`, so
      // `!==` is true for every figure and nothing would ever be dropped.
      if (
        other.diedAt === null ||
        !other.accountIdentity.isEqual(accountIdentity)
      )
        continue;
      other.container.destroy();
      other.fallback.destroy();
      this.otherPlayers.delete(other.characterId);
    }
  }

  /**
   * Everything a figure owes since it was last drawn, bounded at both ends: by
   * the frames that did not run, and by the age of the destination it walks
   * toward — before that destination existed there was nothing to walk toward,
   * so a move landing just before the viewer returns is walked from the moment
   * it arrived rather than paid for all at once.
   *
   * The wall clock rather than the frame delta: Phaser smooths `delta` down to
   * about 16.7 ms while the window is unfocused, which would walk every other
   * player at half speed for as long as it stayed that way.
   */
  private _advanceFigure(other: OtherPlayer, now: number): WalkStep {
    const owed = Math.max(
      0,
      Math.min(now - other.frameAt, now - other.targetAt),
    );
    other.frameAt = now;
    if (owed <= 0) return { x: other.x, y: other.y, moving: null };
    const step = stepToward(
      { x: other.x, y: other.y },
      { x: other.targetX, y: other.targetY },
      MOVE_SPEED,
      owed,
    );
    other.x = step.x;
    other.y = step.y;
    return step;
  }

  private _updateOtherPlayers() {
    const now = performance.now();
    for (const other of this.otherPlayers.values()) {
      const step = this._advanceFigure(other, now);
      standOnGround(other.container, other.x, other.y);
      this._paintDoll(other, {
        characterId: other.characterId,
        alive: other.diedAt === null,
        moving: step.moving,
        action: null,
      });
    }
  }

  // ── Spirit table callbacks ─────────────────────────────────────────────────────

  private _onSpiritRow(row: PersonalSpirit) {
    if (!this._isLocal(row.accountIdentity)) return;
    // Held before the assignment below, because this one callback serves both
    // insert and update and the row carries no history. Null on the first
    // arrival, which is a subscription landing rather than a level gained.
    const previous = this.localSpirit;
    this.localSpirit = row;
    this.spiritLevelText.setText(`Spirit Lv ${row.level}`);
    this.collectionPanel?.setSpiritLevel(row.level);
    this.spiritPanel?.setSpiritLevel(row.level);
    this.spiritPanel?.setSpiritName(row.name);
    this.characterSheet?.setSpiritLevel(row.level);
    this._rebuildCasts();

    // shortcut: any rise in the level announces, including the one
    // `clientConnected`'s spirit reconciliation can apply at login after a
    // curve retune — which would congratulate the player on a slot they already
    // had. Rare, once, and cosmetic; distinguish it by tracking the sacrifice
    // that caused the rise if it ever actually happens.
    if (previous && row.level > previous.level)
      this._announceNewHandSlot(previous.level, row.level);
  }

  /**
   * "New card slot unlocked", on the level-up that actually unlocks one.
   *
   * Hand slots are granted by the personal spirit's level, never the
   * character's (`GAME_DESIGN.md`'s "slots are granted by your spirit, not
   * character level"), so this rides the spirit row. It used to ride the
   * character level-up against a copy of the formula fed character level, which
   * announced slots the player had not been given and stayed silent on the ones
   * they had.
   */
  private _announceNewHandSlot(oldSpiritLevel: number, newSpiritLevel: number) {
    const before = computeHandSlots(oldSpiritLevel);
    const after = computeHandSlots(newSpiritLevel);
    if (after.active <= before.active) return;

    const camW = this.cameras.main.width;
    const camH = this.cameras.main.height;
    const sub = this.add
      .text(camW / 2, camH / 2 - 18, 'New card slot unlocked', {
        fontSize: '16px',
        color: '#ffffff',
        fontFamily: 'monospace',
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(30)
      .setAlpha(0);
    this.tweens.add({
      targets: sub,
      alpha: 1,
      duration: 300,
      yoyo: true,
      hold: 900,
      onComplete: () => sub.destroy(),
    });

    this._flashHandSlot(before.active); // 0-indexed: the newly unlocked slot
  }

  // ── Enemy table callbacks ──────────────────────────────────────────────────────

  private _onEnemyInsert(row: Enemy) {
    const bodyGfx = this.add.graphics();
    bodyGfx.fillStyle(0x8b0000, 1);
    bodyGfx.fillCircle(0, 0, ENEMY_R);
    // Until enemies have art, the body is the circle the hit test uses, so it
    // is squashed like the ground. standOnGround keeps that scale.
    layOnGround(bodyGfx, row.posX, row.posY);
    standOnGround(bodyGfx, row.posX, row.posY);

    const hpBarGfx = this.add.graphics().setDepth(2);
    // "Lv N" above the HP bar, coloured by how it reads against the player.
    const levelLabel = this.add
      .text(0, 0, `Lv ${row.level}`, {
        fontSize: '11px',
        fontFamily: 'monospace',
        color: '#ffffff',
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(2);
    const castCircleGfx = this.add
      .graphics()
      .setDepth(ENEMY_WARNING_DEPTH)
      .setVisible(false);
    layOnGround(castCircleGfx, 0, 0);
    const castBarGfx = this.add.graphics().setDepth(3).setVisible(false);
    const aggroIndicatorGfx = this.add.graphics().setDepth(2).setVisible(false);

    const data: EnemyGfx = {
      enemyId: row.enemyId,
      level: row.level,
      x: row.posX,
      y: row.posY,
      serverX: row.posX,
      serverY: row.posY,
      hp: row.currentHp,
      maxHp: row.maxHp,
      alive: row.alive,
      bodyGfx,
      hpBarGfx,
      levelLabel,
      castCircleGfx,
      castBarGfx,
      aggroIndicatorGfx,
      aggroState: row.aggroState.tag as EnemyGfx['aggroState'],
      castStartedAtMs: row.castStartedAt
        ? Number(row.castStartedAt.microsSinceUnixEpoch) / 1000
        : null,
      castDurationMs: row.castDurationSeconds * 1000,
      castRadius: row.attackRangePx,
      hits: new HeldHits(),
    };
    this._drawEnemyHpBar(data);
    this._updateEnemyLevelLabel(data);
    this.dbEnemies.set(row.enemyId, data);
  }

  private _onEnemyUpdate(old: Enemy, row: Enemy) {
    const data = this.dbEnemies.get(row.enemyId);
    if (!data) return;

    // Position is smoothed toward the new server value each frame in
    // _updateEnemyMovement rather than snapped here (see respawn handling below
    // for the one case — teleporting home — where we do want an instant snap).
    data.serverX = row.posX;
    data.serverY = row.posY;
    // Never held: aiming and warnings must not act on a dead enemy.
    data.alive = row.alive;

    const dmg = old.currentHp - row.currentHp;
    if (dmg !== 0) {
      // Same clock as `hits.expect` — see the note there.
      data.hits.show(this.time.now, () => {
        data.hp = row.currentHp;
        this._drawEnemyHpBar(data);
        if (dmg > 0)
          this._floatText(data, ENEMY_R + 20, `-${dmg}`, { color: '#ff4444' });
      });
    }

    // ── Aggro/cast state transitions ────────────────────────────────────────────
    const wasCasting = old.aggroState.tag === 'Casting';
    const nowCasting = row.aggroState.tag === 'Casting';
    const nowCooldown = row.aggroState.tag === 'Cooldown';
    const nowIdle = row.aggroState.tag === 'Idle';

    // Taking an interest in *this* character specifically: an enemy chasing
    // someone else across the zone is not this player's first fight. Both ids
    // are optional, so they are compared only once both exist — otherwise an
    // untargeted enemy matches a character row that has not arrived yet.
    if (
      old.aggroState.tag === 'Idle' &&
      !nowIdle &&
      row.alive &&
      this.localCharacter !== null &&
      row.targetCharacterId === this.localCharacter.characterId
    ) {
      this._maybeShowHint('firstEnemyAggro');
    }

    if (!wasCasting && nowCasting) {
      // → CASTING: show telegraph
      data.aggroState = 'Casting';
      data.castStartedAtMs = row.castStartedAt
        ? Number(row.castStartedAt.microsSinceUnixEpoch) / 1000
        : Date.now();
      data.castDurationMs = row.castDurationSeconds * 1000;
      data.castCircleGfx.setVisible(true);
      data.castBarGfx.setVisible(true);
    } else if (wasCasting && nowCooldown) {
      // CASTING → COOLDOWN: flash and remove telegraph
      data.aggroState = 'Cooldown';
      data.castCircleGfx.clear();
      data.castCircleGfx.fillStyle(0xff0000, 0.6);
      data.castCircleGfx.fillCircle(data.x, data.y, data.castRadius);
      data.castBarGfx.clear();
      this.time.delayedCall(150, () => {
        data.castCircleGfx.clear();
        data.castCircleGfx.setVisible(false);
        data.castBarGfx.setVisible(false);
      });
    } else if (nowIdle && data.aggroState !== 'Idle') {
      // → IDLE
      data.aggroState = 'Idle';
      data.castStartedAtMs = null;
      data.castCircleGfx.setVisible(false).clear();
      data.castBarGfx.setVisible(false).clear();
    } else {
      data.aggroState = row.aggroState.tag as EnemyGfx['aggroState'];
    }

    if (!row.alive && old.alive) {
      // The row no longer carries the reward — it depends on who killed it, so
      // the client recomputes it from the same curve and the same zone ceiling
      // the server granted through.
      // Classified now, not when shown: the kill may level the character.
      const xp = classifyKillXp(
        data.level,
        this.localCharacter?.level ?? 1,
        this._localZone(),
      );

      data.castCircleGfx.clear().setVisible(false);
      data.castBarGfx.clear().setVisible(false);
      data.aggroIndicatorGfx.clear().setVisible(false);
      data.aggroState = 'Idle';

      // Same clock as `hits.expect` — see the note there.
      data.hits.show(this.time.now, () => {
        this._showFloatingXp(data, xp);
        data.hpBarGfx.setVisible(false);
        data.levelLabel.setVisible(false);
        data.bodyGfx.clear();
        data.bodyGfx.fillStyle(0xffffff, 1);
        data.bodyGfx.fillCircle(0, 0, ENEMY_R);
        this.tweens.add({
          targets: data.bodyGfx,
          alpha: 0,
          duration: 400,
          ease: 'Quad.easeIn',
          onComplete: () => data.bodyGfx.setVisible(false),
        });
      });
    }

    if (row.alive && !old.alive) {
      // Respawn: teleport home instantly (no slide-in) and restore visuals
      data.hits.drop();
      data.hp = row.currentHp;
      data.x = data.serverX = row.posX;
      data.y = data.serverY = row.posY;
      data.aggroState = 'Idle';
      data.castStartedAtMs = null;
      data.castCircleGfx.clear().setVisible(false);
      data.castBarGfx.clear().setVisible(false);
      data.aggroIndicatorGfx.clear().setVisible(false);
      data.bodyGfx.setAlpha(1).setVisible(true);
      data.bodyGfx.clear();
      data.bodyGfx.fillStyle(0x8b0000, 1);
      data.bodyGfx.fillCircle(0, 0, ENEMY_R);
      standOnGround(data.bodyGfx, row.posX, row.posY);
      data.hpBarGfx.setVisible(true);
      data.level = row.level;
      data.levelLabel.setVisible(true);
      this._drawEnemyHpBar(data);
      this._updateEnemyLevelLabel(data);
    }
  }

  private _onEnemyDelete(row: Enemy) {
    const data = this.dbEnemies.get(row.enemyId);
    if (data) {
      data.bodyGfx.destroy();
      data.hpBarGfx.destroy();
      data.levelLabel.destroy();
      data.castCircleGfx.destroy();
      data.castBarGfx.destroy();
      data.aggroIndicatorGfx.destroy();
      this.dbEnemies.delete(row.enemyId);
    }
  }

  /** Smoothly steps each enemy's rendered position toward its server-authoritative
   *  position, repositions its GameObjects, and shows/hides the chase indicator. */
  private _updateEnemyMovement(delta: number) {
    for (const data of this.dbEnemies.values()) {
      data.hits.update(this.time.now);
      if (!data.alive) continue;

      const dx = data.serverX - data.x;
      const dy = data.serverY - data.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > 0.5) {
        const step = ENEMY_LERP_SPEED * (delta / 1000);
        if (step >= dist) {
          data.x = data.serverX;
          data.y = data.serverY;
        } else {
          data.x += (dx / dist) * step;
          data.y += (dy / dist) * step;
        }
      }

      standOnGround(data.bodyGfx, data.x, data.y);
      this._drawEnemyHpBar(data);
      this._updateEnemyLevelLabel(data);

      data.aggroIndicatorGfx.clear();
      if (data.aggroState === 'Chasing') {
        data.aggroIndicatorGfx.setVisible(true);
        const at = worldToRender(data.x, data.y);
        const ix = at.x;
        const iy = at.y - ENEMY_R - 32;
        data.aggroIndicatorGfx.lineStyle(2, 0xff2222, 0.9);
        data.aggroIndicatorGfx.beginPath();
        data.aggroIndicatorGfx.moveTo(ix - 6, iy + 5);
        data.aggroIndicatorGfx.lineTo(ix, iy - 5);
        data.aggroIndicatorGfx.lineTo(ix + 6, iy + 5);
        data.aggroIndicatorGfx.strokePath();
      } else {
        data.aggroIndicatorGfx.setVisible(false);
      }
    }
  }

  // ── Card definition callbacks ─────────────────────────────────────────────────

  private _onCardDefRow(row: CardDefinition) {
    this._cardDefs.set(row.cardDefId, row);
    this.collectionPanel?.onCardDefInsert(row);
    this.spiritPanel?.onCardDefInsert(row);
    this._rebuildCasts();
  }

  private _onItemDefRow(row: ItemDefinition) {
    this._itemDefs.set(row.itemDefId, row);
    this._invalidateAllDolls();
    this.inventoryPanel?.onItemDefRow(row);
    this.characterSheet?.onItemDefRow(row);
  }

  // ── Cast controllers ──────────────────────────────────────────────────────────

  /** True if a held spell was called off. */
  private _cancelCasts(): boolean {
    return cancelAims([...this.casts.values()].map(({ ctrl }) => ctrl));
  }

  /**
   * Reconcile the controllers and the HUD slots with the subscribed rows.
   * Called on every row arrival a slot resolves through, since subscriptions
   * do not deliver in dependency order; a slot whose definition is still in
   * flight simply binds nothing until the next call.
   */
  private _rebuildCasts() {
    if (!this.slotArt) return;
    const char = this.localCharacter;
    const activeCap = this.localSpirit
      ? computeHandSlots(this.localSpirit.level).active
      : 0;
    const descs = char
      ? buildCastDescriptors(
          char.characterId,
          activeCap,
          this.localEquipped.values(),
          (id) => this.localCardInst.get(id)?.cardDefId,
          (id) => this._cardDefs.get(id),
        )
      : [];

    const wanted = new Map(descs.map((d) => [d.slotIndex, d] as const));
    for (const [slot, cur] of this.casts) {
      const next = wanted.get(slot);
      if (next && JSON.stringify(next) === cur.sig) continue;
      cur.ctrl.destroy();
      this.casts.delete(slot);
    }
    for (const d of descs) {
      if (this.casts.has(d.slotIndex)) continue;
      const ctrl = new CastController(this, {
        key: d.key,
        range: d.range,
        halfAngle: d.halfAngle,
        indicatorColor: d.color,
        cooldown: d.cooldownMs,
        mpCost: d.mpCost,
        slotX: this.slot1X + d.slotIndex * (CARD_SW + CARD_GAP),
        slotY: this.slot1Y,
        getPlayerPos: () => this.playerPos,
        isAlive: () => !!this.localCharacter?.alive,
        // Gate on the subscribed server row, less what has been spent since it
        // arrived. The row stays the only MP counter that survives a
        // reconnect; `mpSpentPending` is a debit note for the round trip,
        // cleared by the next row. Without it a second cast fired inside that
        // window passes a gate reading MP the server has already spent, the
        // server refuses it, and the client still plays the whole connected
        // sequence — effect, enemy flash, camera shake, cooldown — for a cast
        // that never happened.
        hasMp: () =>
          (this.localCharacter?.currentMp ?? 0) - this.mpSpentPending >=
          d.mpCost,
        onFire: (nx, ny) => this._executeCast(d, nx, ny),
      });
      this.casts.set(d.slotIndex, { sig: JSON.stringify(d), desc: d, ctrl });
    }

    this.slotArt.clear();
    this.slotLabels.forEach((label, i) => {
      const desc = this.casts.get(i)?.desc;
      label.setText(desc?.name ?? '');
      if (!desc) return;
      this.slotArt.fillStyle(desc.color, 0.45);
      this.slotArt.fillRect(
        this.slot1X + i * (CARD_SW + CARD_GAP) + 2,
        this.slot1Y + 2,
        CARD_SW - 4,
        CARD_SH - 4,
      );
    });

    const passives = this._localPassives();
    this.passiveLabels.forEach((label, i) =>
      label.setText(passives.find((p) => p.slotIndex === i)?.def.name ?? ''),
    );
    this.characterSheet?.setPassives(passives.map((p) => p.def));
    this._updateHud(); // a ward can change both maxima
  }

  // ── Input ─────────────────────────────────────────────────────────────────────

  private _setupInput() {
    this.input.mouse?.disableContextMenu();

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.rightButtonDown()) return;
      if (!this.localCharacter?.alive) return;

      this._cancelCasts();

      const click = cursorToWorld(this.cameras.main, pointer);
      let dest = this._resolveClickTarget(click.x, click.y);
      dest = this._clampWalkable(dest.x, dest.y);
      this.targetX = dest.x;
      this.targetY = dest.y;

      callReducer('move', () =>
        this.conn.reducers.move({ x: dest.x, y: dest.y }),
      );
    });

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.rightButtonDown()) return;
      if (!this.localCharacter?.alive) return;
      if (this._cancelCasts()) return;
      const aim = cursorToWorld(this.cameras.main, pointer);
      this._fireBasicAttack(aim.x, aim.y);
    });

    const kb = this.input.keyboard!;
    kb.on('keydown-F', () => this._pickUpNearest());
    kb.on('keydown-E', () => {
      if (this.nearSpirit) {
        this.spiritPanel.open();
      } else {
        this._showToast('You must be near a spirit to manage your hand.');
      }
    });
    kb.on('keydown-C', () => this.collectionPanel.toggle());
    kb.on('keydown-I', () => this.inventoryPanel.toggle());
    kb.on('keydown-P', () => this.characterSheet.toggle());
    kb.on('keydown-ESC', () => {
      if (this.characterSheet.isOpen()) this.characterSheet.close();
    });

    // A key released while the window is unfocused never delivers its keyup:
    // Phaser's own focus-loss reset only clears `Key` objects made by
    // `addKey`, and every binding here is a `keyboard.on` listener instead.
    // Without this, an aim held across an alt-tab comes back still armed —
    // drawing its indicator with no key down, and swallowing the next
    // right-click as a cancel instead of the swing the player meant.
    // BLUR is the window losing focus; HIDDEN is the document becoming
    // hidden, which a same-window tab switch may raise without a blur. Both
    // are cases where a held key's release goes nowhere, and cancelling costs
    // the player nothing — it clears a flag and an indicator, never a cast.
    const cancelOnBlur = () => {
      this._cancelCasts();
    };
    const lostFocus = [Phaser.Core.Events.BLUR, Phaser.Core.Events.HIDDEN];
    for (const event of lostFocus) this.game.events.on(event, cancelOnBlur);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const event of lostFocus) this.game.events.off(event, cancelOnBlur);
    });
  }

  // ── Toast ─────────────────────────────────────────────────────────────────────

  /** Toasts currently on screen, top-down, so a new one stacks under them. */
  private readonly activeToasts: Phaser.GameObjects.Text[] = [];

  private _showToast(message: string) {
    const W = this.cameras.main.width;
    // Stacked rather than overlaid: two can be drawn in the same frame.
    // Measured from the lowest live toast rather than by summing heights,
    // because they expire out of order and the ones left behind keep the y they
    // were given. Top-aligned so the offset is exact without knowing this
    // toast's own height.
    const y = this.activeToasts.reduce(
      (lowest, t) => Math.max(lowest, t.y + t.height + 8),
      100,
    );
    const txt = this.add
      .text(W / 2, y, message, {
        fontSize: '14px',
        color: '#ffffff',
        fontFamily: 'monospace',
        backgroundColor: '#000000cc',
        padding: { x: 12, y: 8 },
        align: 'center',
      })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(30)
      .setAlpha(0);
    this.activeToasts.push(txt);

    this.tweens.add({
      targets: txt,
      alpha: 1,
      duration: 150,
      yoyo: true,
      hold: 1600,
      onComplete: () => {
        this.activeToasts.splice(this.activeToasts.indexOf(txt), 1);
        txt.destroy();
      },
    });
  }

  // ── Tutorial hints ────────────────────────────────────────────────────────────

  /**
   * Hint ids drawn this session. The server learns of a hint only when it is
   * closed, so this is what keeps the same event from opening it twice.
   */
  private readonly hintsShownThisSession = new Set<number>();
  private hintNotes!: HintNotes;

  /**
   * Whether a drop is one the local player can actually see lying there.
   *
   * `card_drop` and `item_drop` are subscribed unfiltered, so their insert
   * callbacks also fire for other zones, for drops from another player's kill
   * across the map, for rows already on the ground when the subscription
   * first syncs, and for drops landing while this player is dead. Teaching
   * "stand over it and press F" about any of those spends the hint on
   * something the player cannot see, and it is spent for good.
   *
   * On screen, not merely in range: the camera's view is what makes the hint's
   * instruction followable. A stale drop that is on screen at sync still
   * counts, because it is a real drop the player can walk onto.
   */
  private _dropIsHere(row: { zoneId: number; posX: number; posY: number }) {
    const at = worldToRender(row.posX, row.posY);
    return (
      this.localCharacter !== null &&
      this.localCharacter.alive &&
      this.localCharacter.zoneId === row.zoneId &&
      this.cameras.main.worldView.contains(at.x, at.y)
    );
  }

  /**
   * Show the hint this trigger owes, if any, and record it once it is closed.
   *
   * Reads the account row live rather than caching it: the subscription keeps
   * it current, and a missing identity or row means "say nothing" for the same
   * reason the prologue does — a hint the server cannot be told about would
   * re-show on every trigger.
   */
  private _maybeShowHint(trigger: HintTrigger): void {
    const id = this.conn.identity;
    if (!id) return;

    const progress = this.conn.db.accountProgress.accountIdentity.find(id);
    if (!progress) return;

    const seen = [
      ...progress.unlockedMilestoneIds,
      ...this.hintsShownThisSession,
    ];
    const hint = nextTutorialHint(trigger, seen, progress.tutorialCompleted);
    if (!hint) return;

    this.hintsShownThisSession.add(hint.id);
    this.hintNotes.show(hint, () =>
      callReducer('mark_milestone_seen', () =>
        this.conn.reducers.markMilestoneSeen({ milestoneId: hint.id }),
      ),
    );
  }

  // ── Tile collision helpers ────────────────────────────────────────────────────

  private _isSolid(worldX: number, worldY: number): boolean {
    const R = PLAYER_R + 2;
    return (
      this._tileSolid(worldX - R, worldY) ||
      this._tileSolid(worldX + R, worldY) ||
      this._tileSolid(worldX, worldY - R) ||
      this._tileSolid(worldX, worldY + R)
    );
  }

  private _tileSolid(worldX: number, worldY: number): boolean {
    const tx = Math.floor(worldX / TILE_SIZE);
    const ty = Math.floor(worldY / TILE_SIZE);
    if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return true;
    return isSolid(ZONE.terrain[ty][tx]);
  }

  private _clampWalkable(tx: number, ty: number): { x: number; y: number } {
    if (!this._isSolid(tx, ty)) return { x: tx, y: ty };

    const px = this.playerPos.x;
    const py = this.playerPos.y;
    const dx = tx - px;
    const dy = ty - py;

    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 10; i++) {
      const mid = (lo + hi) / 2;
      if (this._isSolid(px + dx * mid, py + dy * mid)) hi = mid;
      else lo = mid;
    }
    return { x: px + dx * lo, y: py + dy * lo };
  }

  // ── Movement helpers ──────────────────────────────────────────────────────────

  private _resolveClickTarget(
    clickX: number,
    clickY: number,
  ): { x: number; y: number } {
    for (const data of this.dbEnemies.values()) {
      if (!data.alive) continue;
      const dx = clickX - data.x;
      const dy = clickY - data.y;
      if (dx * dx + dy * dy < STOP_RADIUS * STOP_RADIUS) {
        const pdx = data.x - this.playerPos.x;
        const pdy = data.y - this.playerPos.y;
        const pDist = Math.sqrt(pdx * pdx + pdy * pdy);
        if (pDist <= STOP_RADIUS)
          return { x: this.playerPos.x, y: this.playerPos.y };
        return {
          x: data.x - (pdx / pDist) * STOP_RADIUS,
          y: data.y - (pdy / pDist) * STOP_RADIUS,
        };
      }
    }
    return { x: clickX, y: clickY };
  }

  // ── Cast telegraph ────────────────────────────────────────────────────────────

  private _updateCastTelegraphs() {
    const now = this.time.now;
    for (const [, data] of this.dbEnemies) {
      if (data.aggroState !== 'Casting' || data.castStartedAtMs === null)
        continue;

      const elapsed = Date.now() - data.castStartedAtMs;
      const fraction = Math.min(elapsed / data.castDurationMs, 1.0);
      const pulse = 1.0 + 0.04 * Math.sin((now / 300) * Math.PI);
      const r = data.castRadius * pulse;

      data.castCircleGfx.clear();
      data.castCircleGfx.fillStyle(0xff2222, 0.12);
      data.castCircleGfx.fillCircle(data.x, data.y, r);
      data.castCircleGfx.lineStyle(2, 0xff2222, 0.85);
      data.castCircleGfx.strokeCircle(data.x, data.y, r);

      this._drawCastBar(data, fraction);
    }
  }

  private _drawCastBar(data: EnemyGfx, fraction: number) {
    const remaining = 1.0 - fraction;
    const W = 48,
      H = 4;
    const at = worldToRender(data.x, data.y);
    const bx = at.x - W / 2;
    const by = at.y - ENEMY_R - 26;

    // White (remaining=1) → red (remaining=0)
    const gb = Math.round(255 * remaining);
    const barColor = (0xff << 16) | (gb << 8) | gb;

    data.castBarGfx.clear();
    data.castBarGfx.fillStyle(0x222222, 0.85);
    data.castBarGfx.fillRect(bx, by, W, H);
    if (remaining > 0.001) {
      data.castBarGfx.fillStyle(barColor, 1);
      data.castBarGfx.fillRect(bx, by, W * remaining, H);
    }
  }

  // ── Player hit feedback ───────────────────────────────────────────────────────

  private _showPlayerHitFeedback(damage: number) {
    const W = this.cameras.main.width;
    const H = this.cameras.main.height;

    const vignette = this.add.graphics().setScrollFactor(0).setDepth(16);
    vignette.fillStyle(0xff0000, 0.35);
    vignette.fillRect(0, 0, W, H);
    this.tweens.add({
      targets: vignette,
      alpha: 0,
      duration: 300,
      ease: 'Quad.easeOut',
      onComplete: () => vignette.destroy(),
    });

    this._floatText(this.playerPos, 10 - DOLL_TOP, `-${damage}`, {
      color: '#ff4444',
      fontSize: '18px',
      strokeThickness: 3,
    });
  }

  /**
   * The marks a kill just paid, rising off the character who earned them, in
   * the same gold as the XP float on the corpse.
   *
   * The amount read is the difference on the character row, which is what the
   * server actually credited — not a client-side re-derivation of
   * `computeKillMarks`. The row is where the number is authoritative, a
   * re-derivation would be a second mirror to keep honest, and reading the
   * delta shows whatever pays marks next without being taught about it.
   *
   * Only a gain floats. Death zeroes the same column on the same row, and
   * `-317` over your own corpse is the death overlay's news to break, not a
   * combat readout's.
   */
  private _showMarksGained = realizes(
    SwTraceables.SW_067_THE_HUD_AND_THE_CHARACTER_SHEET_SHOW_THE_ACTIVE_CHARACTERS_OWN_MARKS,
    (amount: bigint) => {
      this._floatText(
        this.playerPos,
        // Clear of where a hit's own number sits: the mob's last swing can land
        // in the same frame as the blow that killed it.
        34 - DOLL_TOP,
        `+${amount} Marks`,
        { color: '#ffdd55', duration: 1000 },
      );
    },
  );

  /**
   * A number that rises from `lift` pixels above a world position and fades — the one shape every
   * combat readout in this scene uses: damage dealt, damage taken, the XP a
   * kill paid and the marks it paid. Written once because a fourth hand-rolled
   * copy of the same tween is how they drift apart.
   */
  private _floatText(
    from: { x: number; y: number },
    lift: number,
    label: string,
    opts: {
      color: string;
      fontSize?: string;
      strokeThickness?: number;
      duration?: number;
    },
  ) {
    const at = worldToRender(from.x, from.y);
    const y = at.y - lift;
    const txt = this.add
      .text(at.x, y, label, {
        fontSize: opts.fontSize ?? '16px',
        color: opts.color,
        fontFamily: 'monospace',
        stroke: '#000000',
        strokeThickness: opts.strokeThickness ?? 2,
      })
      .setOrigin(0.5)
      .setDepth(10);

    this.tweens.add({
      targets: txt,
      y: y - 40,
      alpha: 0,
      duration: opts.duration ?? 800,
      ease: 'Quad.easeOut',
      onComplete: () => txt.destroy(),
    });
  }

  // ── Enemy HP bar ──────────────────────────────────────────────────────────────

  private _drawEnemyHpBar(data: EnemyGfx) {
    const W = 48,
      H = 6;
    const at = worldToRender(data.x, data.y);
    const bx = at.x - W / 2;
    const by = at.y - ENEMY_R - 14;
    data.hpBarGfx.clear();
    data.hpBarGfx.fillStyle(0x333333, 1);
    data.hpBarGfx.fillRect(bx, by, W, H);
    if (data.hp > 0) {
      data.hpBarGfx.fillStyle(0xff3333, 1);
      data.hpBarGfx.fillRect(bx, by, W * (data.hp / data.maxHp), H);
    }
  }

  /**
   * Reposition and recolour the "Lv N" label above the HP bar. The colour is
   * relative to the local character, so it is refreshed both as the enemy moves
   * and when the player levels (; band logic in enemyLevelBand.ts).
   */
  private _updateEnemyLevelLabel(data: EnemyGfx) {
    const playerLevel = this.localCharacter?.level ?? 1;
    const at = worldToRender(data.x, data.y);
    data.levelLabel.setPosition(at.x, at.y - ENEMY_R - 26);
    data.levelLabel.setText(`Lv ${data.level}`);
    data.levelLabel.setColor(enemyLevelColor(data.level, playerLevel));
  }

  /** Recolour every enemy label — called when the local character's level changes. */
  private _refreshAllEnemyLevelLabels() {
    for (const data of this.dbEnemies.values()) {
      this._updateEnemyLevelLabel(data);
    }
  }

  // ── Combat ────────────────────────────────────────────────────────────────────

  /**
   * Read from the subscribed rows at swing time rather than cached: a swing is
   * rare next to row arrivals, and a cache would need rebuilding on three tables
   * (equipped item, item instance, item definition) that arrive in no fixed order.
   */
  /**
   * The character's bag capacity, defaulting to the opening size until their
   * row has arrived — the same size the server would have created it at.
   */
  private _bagSlots(): number {
    return (
      this.localCharacter?.bagSlots ??
      INVENTORY_CONFIG.startRows * INVENTORY_CONFIG.slotsPerRow
    );
  }

  /** Instances held rather than worn, counted as index.ts#_carriedItemCount does. */
  private _carriedItemCount(): number {
    const worn = new Set(
      [...this.localEquippedItem.values()].map((e) => e.itemInstanceId),
    );
    let carried = 0;
    for (const id of this.localItemInst.keys()) if (!worn.has(id)) carried++;
    return carried;
  }

  private _basicAttackGeometry() {
    const id = this.localCharacter?.characterId;
    const weapon =
      id === undefined
        ? undefined
        : findMainHandDef(
            id,
            this.localEquippedItem.values(),
            (instId) => this.localItemInst.get(instId)?.itemDefId,
            (defId) => this._itemDefs.get(defId),
          );
    return basicAttackGeometry(weapon);
  }

  private _fireBasicAttack(worldX: number, worldY: number) {
    if (this.time.now - this.lastAttackTime < ATTACK_COOLDOWN) return;
    this.lastAttackTime = this.time.now;

    const ox = this.playerPos.x;
    const oy = this.playerPos.y;
    const dx = worldX - ox;
    const dy = worldY - oy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist === 0) return;

    const nx = dx / dist;
    const ny = dy / dist;
    const geo = this._basicAttackGeometry();
    const travelDist = Math.min(dist, geo.range);
    this._playDollAction('Physical', nx, ny);

    this._muzzleFlash(ox, oy);
    showOutline(
      this,
      {
        x: ox,
        y: oy,
        aim: Math.atan2(ny, nx),
        range: geo.range,
        halfAngle: geo.halfAngle,
      },
      0xffffff,
    );

    const proj = this.add.graphics();
    proj.fillStyle(0xffffaa, 1);
    proj.fillCircle(0, 0, 5);
    const start = worldToRender(ox, oy);
    const end = worldToRender(ox + nx * travelDist, oy + ny * travelDist);
    proj.setPosition(start.x, start.y);
    proj.setDepth(ATTACK_DEPTH);

    // The projectile is decoration. Geometry is confirmed now, against the cone
    // the player just aimed and the positions they aimed it at — waiting for the
    // tween's onComplete resolved the hit up to half a second later, by which
    // time chasing enemies had moved and the answer was about a cone nobody saw.
    this.tweens.add({
      targets: proj,
      x: end.x,
      y: end.y,
      duration: (travelDist / geo.range) * REACH_MS,
      ease: 'Linear',
      onComplete: () => proj.destroy(),
    });

    const hit: EnemyGfx[] = [];
    for (const [, data] of this.dbEnemies) {
      if (!data.alive) continue;
      if (
        shapeHitsCircle(
          geo.shape,
          data.x,
          data.y,
          ox,
          oy,
          nx,
          ny,
          ENEMY_R,
          geo.range,
        )
      )
        hit.push(data);
    }
    // Hand slot -1 = bare weapon swing (no card) — server resolves real damage.
    // Nothing connected means nothing to send: a swing costs no MP.
    if (hit.length > 0) {
      this._sendCast(-1, hit);
      this._landHits(hit, ox, oy, geo.range, () =>
        this.cameras.main.shake(100, 0.002),
      );
    }
  }

  /** One reducer call per cast — see damageEnemy: the server bills it once. */
  private _sendCast(handSlot: number, hit: EnemyGfx[], onRefused?: () => void) {
    callReducer(
      'damageEnemy',
      () =>
        this.conn.reducers.damageEnemy({
          handSlot,
          enemyIds: hit.map((data) => data.enemyId),
        }),
      onRefused,
    );
  }

  /**
   * The friendly half of the same deal: one call per cast, naming the
   * characters the shape reached instead of the enemies. The server derives
   * the card from the hand slot and refuses one that does not heal, so the
   * client never names a card here either.
   */
  private _sendHeal(
    handSlot: number,
    reached: HealTarget[],
    onRefused?: () => void,
  ) {
    callReducer(
      'healCharacters',
      () =>
        this.conn.reducers.healCharacters({
          handSlot,
          characterIds: reached.map((target) => target.characterId),
        }),
      onRefused,
    );
  }

  /**
   * Every character the cast's shape covers, the local one included: a heal
   * aimed at yourself is the same cast as a heal aimed at somebody else, and
   * the server resolves each named character once.
   *
   * A figure is taken by the point it stands on, the same way an enemy is, so
   * the area a player sees is the area that decides who was reached.
   */
  private _charactersInShape(
    d: CastDescriptor,
    ox: number,
    oy: number,
    nx: number,
    ny: number,
  ): HealTarget[] {
    const reached: HealTarget[] = [];
    const local = this.localCharacter;
    if (
      local?.alive &&
      shapeHitsCircle(d.shape, ox, oy, ox, oy, nx, ny, PLAYER_R)
    )
      reached.push({ characterId: local.characterId, x: ox, y: oy });
    for (const [characterId, other] of this.otherPlayers) {
      if (other.diedAt !== null) continue;
      if (shapeHitsCircle(d.shape, other.x, other.y, ox, oy, nx, ny, OTHER_R))
        reached.push({ characterId, x: other.x, y: other.y });
    }
    return reached;
  }

  private _executeCast(d: CastDescriptor, nx: number, ny: number) {
    // Booked before anything is drawn, so a second cast in the same round trip
    // is gated on MP this one has already committed. A refused cast is rolled
    // back whole and writes no row, so the booking has to be undone by hand or
    // the gate would withhold MP the player still has — indefinitely, once HP
    // and MP are both full and nothing else writes the character row.
    this.mpSpentPending += d.mpCost;
    this._updateHud();
    this._playDollAction(d.school, nx, ny);
    const ox = this.playerPos.x;
    const oy = this.playerPos.y;

    this._muzzleFlash(ox, oy);
    playCastEffect(this, {
      slug: d.slug,
      x: ox,
      y: oy,
      aim: Math.atan2(ny, nx),
      range: d.range,
      halfAngle: d.halfAngle,
    });

    // A heal goes to its own door with the characters it reached, and never
    // touches the enemy path: the server refuses a heal card at `damage_enemy`,
    // so sending enemies here would spend the MP on a rejection.
    if (d.heals) {
      const reached = this._charactersInShape(d, ox, oy, nx, ny);
      this._sendHeal(d.slotIndex, reached, () => {
        this.mpSpentPending = Math.max(0, this.mpSpentPending - d.mpCost);
        this._updateHud();
      });
      // The server decides how much of the heal each target can take, so this
      // marks who the cast reached and not what it was worth.
      for (const target of reached)
        this.time.delayedCall(
          impactDelayMs(Math.hypot(target.x - ox, target.y - oy), d.range),
          () => showHitFlash(this, target.x, target.y, PLAYER_R + 6, d.color),
        );
      return;
    }

    // Resolved at cast time, for the same reason the basic attack is.
    const hit: EnemyGfx[] = [];
    for (const [, data] of this.dbEnemies) {
      if (!data.alive) continue;
      if (shapeHitsCircle(d.shape, data.x, data.y, ox, oy, nx, ny, ENEMY_R))
        hit.push(data);
    }
    // One call per cast, empty list included: the server charges the card's MP
    // for casting, not for connecting, and the client never names a card.
    this._sendCast(d.slotIndex, hit, () => {
      // Never below zero: a `move` or regen row committed before this cast can
      // arrive after it and clear the note already, and a negative note would
      // make the gate more permissive than the server — the phantom cast this
      // whole mechanism exists to stop.
      this.mpSpentPending = Math.max(0, this.mpSpentPending - d.mpCost);
      this._updateHud();
    });
    this._landHits(hit, ox, oy, d.range, (data) => {
      showHitFlash(this, data.x, data.y, ENEMY_R + 6, d.color);
      this.cameras.main.shake(120, 0.003);
    });
  }

  /** Runs `land` for each struck enemy when the attack is seen to reach it. */
  private _landHits(
    hit: EnemyGfx[],
    ox: number,
    oy: number,
    range: number,
    land: (data: EnemyGfx) => void,
  ) {
    for (const data of hit) {
      const distance = Math.hypot(data.x - ox, data.y - oy);
      // `this.time.now` here and in both `hits.show` calls must stay the same
      // clock: the due time a held answer waits for is only guaranteed to be at
      // or after its own impact because the two are stamped from one monotonic
      // sequence. A different clock on either side breaks that silently.
      data.hits.expect(this.time.now + impactDelayMs(distance, range), () =>
        land(data),
      );
    }
  }

  /**
   * The zone row the local character is standing in, if it has arrived.
   *
   * The server refuses a kill whose enemy is in another zone (see
   * index.ts#damageEnemy), so this is also the zone every kill is scored
   * against — the client does not need to track the corpse's zone separately.
   */
  private _localZone(): Zone | undefined {
    const zoneId = this.localCharacter?.zoneId;
    return zoneId === undefined ? undefined : this._zones.get(zoneId);
  }

  /**
   * Floating XP text over an enemy corpse — same style as damage numbers,
   * yellow. Zero is a category rather than a quantity, so it reads as words
   * instead of "+0 XP", and which words depends on why it is zero: grey
   * "Zone mastered" when the killer has out-levelled the zone entirely, grey
   * "No XP" when this one mob was simply beneath them.
   */
  private _showFloatingXp(corpse: EnemyGfx, display: KillXpDisplay) {
    this._floatText(corpse, ENEMY_R + 20, killXpLabel(display), {
      color: display.kind === 'granted' ? '#ffdd55' : '#888888',
      duration: 1000,
    });
  }

  /**
   * The character level-up flourish. Takes only the new level: the old one was
   * read solely by the card-slot line, which now rides the spirit row, and
   * leaving the parameter would invite someone to put slot logic back on a
   * level that grants none.
   */
  private _triggerLevelUp(newLevel: number) {
    const x = this.playerPos.x;
    const y = this.playerPos.y;

    // Golden flash expanding from the player sprite.
    const flash = this.add.graphics().setDepth(5);
    layOnGround(flash, x, y);
    flash.lineStyle(4, 0xffd700, 1);
    flash.strokeCircle(0, 0, PLAYER_R);
    this.tweens.add({
      targets: flash,
      scaleX: '*=6',
      scaleY: '*=6',
      alpha: 0,
      duration: 600,
      ease: 'Quad.easeOut',
      onComplete: () => flash.destroy(),
    });

    // Large centred "LEVEL N" text, fading in and out over ~1.5s.
    const camW = this.cameras.main.width;
    const camH = this.cameras.main.height;
    const txt = this.add
      .text(camW / 2, camH / 2 - 60, `LEVEL ${newLevel}`, {
        fontSize: '48px',
        color: '#ffd700',
        fontFamily: 'monospace',
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(30)
      .setAlpha(0);
    this.tweens.add({
      targets: txt,
      alpha: 1,
      duration: 300,
      yoyo: true,
      hold: 900,
      onComplete: () => txt.destroy(),
    });

    // HP/MP already refilled server-side (see index.ts#_grantXp) — the HUD bars
    // pick that up on the next _updateHud() call, same as any other char update.

    // No card-slot line here: slots are the spirit's to grant, and a character
    // level-up gives none. _announceNewHandSlot rides the spirit row instead.
  }

  /**
   * The one-time "this zone has nothing left to teach you" message, shown on
   * the level-up that first carries a character to a tutorial zone's ceiling.
   *
   * It rides the level-up rather than the death that stamps the account flag,
   * so a player is told the moment it happens. The wording is the zone's, not
   * the client's: a zone with no `masteredMessage` authored simply says
   * nothing, the same as a zone whose row has not arrived.
   */
  private _maybeShowZoneMastered(oldLevel: number, row: Character) {
    if (this.masteredShownFor.has(row.characterId)) return;
    const zone = this._zones.get(row.zoneId);
    if (!crossedZoneMastery(oldLevel, row.level, zone)) return;
    const message = zone?.masteredMessage;
    if (!message) return;
    this.masteredShownFor.add(row.characterId);

    // Sits below the "LEVEL N" flourish firing on the same update, so both
    // read as one moment rather than overprinting each other.
    const txt = this.add
      .text(
        this.cameras.main.width / 2,
        this.cameras.main.height / 2 + 24,
        message,
        {
          fontSize: '22px',
          color: '#cbb9ff',
          fontFamily: 'monospace',
          stroke: '#000000',
          strokeThickness: 4,
          align: 'center',
        },
      )
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(30)
      .setAlpha(0);
    this.tweens.add({
      targets: txt,
      alpha: 1,
      duration: 400,
      yoyo: true,
      hold: 2400,
      onComplete: () => txt.destroy(),
    });
  }

  /** Briefly flash the outline of one active-hand-slot rectangle (see _drawCardSlots). */
  private _flashHandSlot(index: number) {
    const rectX = this.slot1X + index * (CARD_SW + CARD_GAP);
    const rectY = this.slot1Y;
    const g = this.add.graphics().setScrollFactor(0).setDepth(12);
    g.lineStyle(3, 0xffd700, 1);
    g.strokeRect(rectX, rectY, CARD_SW, CARD_SH);
    this.tweens.add({
      targets: g,
      alpha: { from: 1, to: 0.2 },
      duration: 300,
      yoyo: true,
      repeat: 3,
      onComplete: () => g.destroy(),
    });
  }

  private _muzzleFlash(x: number, y: number) {
    const flash = this.add.graphics();
    flash.fillStyle(0xffffff, 1);
    flash.fillCircle(0, 0, PLAYER_R);
    layOnGround(flash, x, y);
    flash.setDepth(ATTACK_DEPTH);
    flash.setAlpha(0.9);

    this.tweens.add({
      targets: flash,
      scaleX: '*=2',
      scaleY: '*=2',
      alpha: 0,
      duration: 150,
      ease: 'Quad.easeOut',
      onComplete: () => flash.destroy(),
    });
  }

  // ── Drawing helpers ───────────────────────────────────────────────────────────

  private _drawDottedLine(
    g: Phaser.GameObjects.Graphics,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ) {
    const DOT_SPACING = 12;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.sqrt(dx * dx + dy * dy);
    const nx = dx / len;
    const ny = dy / len;
    g.fillStyle(0xffffff, 0.35);
    for (let d = DOT_SPACING; d < len; d += DOT_SPACING) {
      g.fillCircle(x1 + nx * d, y1 + ny * d, 2);
    }
  }

  // ── Death overlay ─────────────────────────────────────────────────────────────

  private _createDeathOverlay() {
    const W = this.cameras.main.width;
    const H = this.cameras.main.height;

    this.deathOverlay = this.add.graphics().setScrollFactor(0).setDepth(20);
    this.deathOverlay.fillStyle(0x000000, 0.72);
    this.deathOverlay.fillRect(0, 0, W, H);
    this.deathOverlay.setVisible(false);

    this.deathText = this.add
      .text(W / 2, H / 2 - 50, 'YOU DIED', {
        fontSize: '72px',
        color: '#cc2222',
        fontFamily: 'monospace',
        stroke: '#000000',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(21)
      .setVisible(false);

    this.returnBtn = this.add
      .text(W / 2, H / 2 + 60, '[ RETURN ]', {
        fontSize: '24px',
        color: '#ffffff',
        fontFamily: 'monospace',
        backgroundColor: '#1a1a2e',
        padding: { x: 24, y: 10 },
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(21)
      .setVisible(false)
      .setInteractive({ useHandCursor: true });

    this.returnBtn.on('pointerover', () => this.returnBtn.setColor('#ffcc44'));
    this.returnBtn.on('pointerout', () => this.returnBtn.setColor('#ffffff'));
    this.returnBtn.on('pointerdown', () => {
      this.returnBtn.setVisible(false);
      callReducer('startLife', () =>
        this.conn.reducers.startLife({ spiritName: 'your spirit' }),
      );
    });
  }

  private _showDeathOverlay(survived: string[] = [], lost: string[] = []) {
    this.isDead = true;
    this._cancelCasts();
    this.moveLine.clear();
    this.collectionPanel.close();
    this.spiritPanel.close();
    this.deathOverlay.setVisible(true);

    const W = this.cameras.main.width;
    const H = this.cameras.main.height;
    const lines = [
      survived.length
        ? `Survived (attuned): ${survived.join(', ')}`
        : 'No cards were attuned.',
      lost.length ? `Lost: ${lost.join(', ')}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    this.deathSummaryText = this.add
      .text(W / 2, H / 2 - 140, lines, {
        fontSize: '13px',
        color: '#aaaaaa',
        fontFamily: 'monospace',
        align: 'center',
        lineSpacing: 6,
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(21);
    this.time.delayedCall(3500, () => {
      if (this.deathSummaryText) {
        this.tweens.add({
          targets: this.deathSummaryText,
          alpha: 0,
          duration: 500,
          onComplete: () => {
            this.deathSummaryText?.destroy();
            this.deathSummaryText = null;
          },
        });
      }
    });

    this.deathText.setVisible(true);
    this.time.delayedCall(2000, () => {
      if (this.isDead) this.returnBtn.setVisible(true);
    });
  }

  private _hideDeathOverlay() {
    this.isDead = false;
    this.deathSummaryText?.destroy();
    this.deathSummaryText = null;
    this.deathOverlay.setVisible(false);
    this.deathText.setVisible(false);
    this.returnBtn.setVisible(false);
  }

  // ── HUD creation ──────────────────────────────────────────────────────────────

  private _createHud() {
    const W = this.cameras.main.width;
    const H = this.cameras.main.height;

    this.hudBars = this.add.graphics().setScrollFactor(0).setDepth(10);

    const mono: Phaser.Types.GameObjects.Text.TextStyle = {
      fontSize: '13px',
      color: '#ffffff',
      fontFamily: 'monospace',
    };

    this.hpText = this.add
      .text(16, 15, 'HP  ---', mono)
      .setScrollFactor(0)
      .setDepth(11);
    this.mpText = this.add
      .text(16, 41, 'MP  ---', mono)
      .setScrollFactor(0)
      .setDepth(11);

    this.levelText = this.add
      .text(W - 16, 16, 'Lv 1', {
        fontSize: '16px',
        color: '#ffffff',
        fontFamily: 'monospace',
      })
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(11);

    this.spiritLevelText = this.add
      .text(W - 16, 40, 'Spirit Lv 1', {
        fontSize: '14px',
        color: '#a0c4ff',
        fontFamily: 'monospace',
      })
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(11);

    // The life's money, right under the two levels: it is what those two
    // numbers are being gambled against, and it is gone the moment the
    // character is.
    this.marksText = this.add
      .text(W - 16, 62, 'Marks 0', {
        fontSize: '14px',
        color: '#ffdd55',
        fontFamily: 'monospace',
      })
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(11);

    // XP bar — thin strip along the bottom edge, full width.
    this.xpBarGfx = this.add.graphics().setScrollFactor(0).setDepth(10);
    this.xpBarText = this.add
      .text(W / 2, H - 16, '', {
        fontSize: '11px',
        color: '#ffffff',
        fontFamily: 'monospace',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(11);

    this._drawCardSlots(W, H);
    this._updateHud();
  }

  private _drawCardSlots(camW: number, camH: number) {
    const activeCount = 10;
    const passiveCount = 5;
    const activeW = activeCount * CARD_SW + (activeCount - 1) * CARD_GAP;
    const passiveW = passiveCount * CARD_SW + (passiveCount - 1) * CARD_GAP;
    const activeY = camH - CARD_SH - 12;
    const passiveY = activeY - CARD_SH - 8;
    const ax = (camW - activeW) / 2;
    const px = (camW - passiveW) / 2;

    this.slot1X = ax;
    this.slot1Y = activeY;

    const g = this.add.graphics().setScrollFactor(0).setDepth(10);
    g.lineStyle(2, 0xffffff, 0.35);
    for (let i = 0; i < activeCount; i++) {
      g.strokeRect(ax + i * (CARD_SW + CARD_GAP), activeY, CARD_SW, CARD_SH);
    }
    for (let i = 0; i < passiveCount; i++) {
      g.strokeRect(px + i * (CARD_SW + CARD_GAP), passiveY, CARD_SW, CARD_SH);
    }

    this.slotArt = this.add.graphics().setScrollFactor(0).setDepth(10);
    const label = (x: number, y: number) => (_: unknown, i: number) =>
      this.add
        .text(x + i * (CARD_SW + CARD_GAP) + CARD_SW / 2, y + CARD_SH / 2, '', {
          fontSize: '9px',
          color: '#ffffff',
          fontFamily: 'monospace',
          align: 'center',
          wordWrap: { width: CARD_SW - 4 },
        })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(11);
    this.slotLabels = Array.from({ length: activeCount }, label(ax, activeY));
    this.passiveLabels = Array.from(
      { length: passiveCount },
      label(px, passiveY),
    );
  }

  // ── HUD update ────────────────────────────────────────────────────────────────

  private _updateHud = realizes(
    SwTraceables.SW_067_THE_HUD_AND_THE_CHARACTER_SHEET_SHOW_THE_ACTIVE_CHARACTERS_OWN_MARKS,
    () => {
      const c = this.localCharacter;
      const BAR_W = 200,
        BAR_H = 18,
        X = 12;

      this.hudBars.clear();
      this.hudBars.fillStyle(0x2a0000, 0.85).fillRect(X, 12, BAR_W, BAR_H);
      this.hudBars.fillStyle(0x001a3a, 0.85).fillRect(X, 38, BAR_W, BAR_H);

      if (c) {
        const hp = Math.max(0, c.currentHp);
        // Less what the casts in flight have committed, so the bar and the
        // cast gate never name different numbers: a bar reading full while
        // every slot flashes red reads as a broken game.
        const mp = Math.max(0, c.currentMp - this.mpSpentPending);
        const { maxHp: mhp, maxMp: mmp } = this._localMaxResources();

        if (hp > 0)
          this.hudBars
            .fillStyle(0xef5350, 1)
            .fillRect(X, 12, BAR_W * (hp / mhp), BAR_H);
        if (mp > 0)
          this.hudBars
            .fillStyle(0x42a5f5, 1)
            .fillRect(X, 38, BAR_W * (mp / mmp), BAR_H);

        this.hpText.setText(`HP  ${hp} / ${mhp}`);
        this.mpText.setText(`MP  ${mp} / ${mmp}`);
        this.levelText.setText(`Lv ${c.level}`);
        this.marksText.setText(`Marks ${c.marks}`);

        const { level, levelStart, levelEnd } = xpProgress(c.xp);
        const span = levelEnd - levelStart;
        const progress = c.xp - levelStart;
        const frac = span > 0n ? Number(progress) / Number(span) : 1;

        const barW = this.cameras.main.width;
        const barH = 6;
        const barY = this.cameras.main.height - barH;
        this.xpBarGfx.clear();
        this.xpBarGfx.fillStyle(0x1a1a2a, 0.9).fillRect(0, barY, barW, barH);
        this.xpBarGfx
          .fillStyle(0xffdd55, 1)
          .fillRect(0, barY, barW * Math.max(0, Math.min(1, frac)), barH);
        this.xpBarText.setPosition(barW / 2, barY - 10);
        this.xpBarText.setText(
          level >= 50
            ? `Lv ${level} — MAX`
            : `Lv ${level} — ${progress} / ${span} XP`,
        );
      } else {
        this.hpText.setText('HP  ---');
        this.mpText.setText('MP  ---');
        this.marksText.setText('Marks ---');
        this.xpBarGfx.clear();
        this.xpBarText.setText('');
      }

      if (this.localSpirit) {
        this.spiritLevelText.setText(`Spirit Lv ${this.localSpirit.level}`);
      }
    },
  );

  // ── Card drops ────────────────────────────────────────────────────────────────

  private _onDropInsert(row: CardDrop) {
    if (this._dropIsHere(row)) this._maybeShowHint('firstCardDrop');

    const def = this._cardDefs.get(row.cardDefId);
    const rarity = def ? _rarityTag(def.rarity) : 'Common';
    const color = DROP_COLORS[rarity] ?? 0xcccccc;

    const gfx = this.add.graphics().setDepth(1);
    gfx.fillStyle(color, 0.9);
    gfx.fillCircle(row.posX, row.posY, 8);
    gfx.lineStyle(1.5, 0xffffff, 0.5);
    gfx.strokeCircle(row.posX, row.posY, 8);
    layOnGround(gfx, 0, 0);
    this.tweens.add({
      targets: gfx,
      alpha: { from: 0.5, to: 1.0 },
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    const at = worldToRender(row.posX, row.posY);
    const label = this.add
      .text(at.x, at.y - 18, 'F', {
        fontSize: '10px',
        color: '#ffffff',
        fontFamily: 'monospace',
        backgroundColor: '#00000099',
        padding: { x: 3, y: 1 },
      })
      .setOrigin(0.5)
      .setDepth(3)
      .setVisible(false);

    this.worldDrops.set(row.dropId, {
      drop: { kind: 'card', id: row.dropId, posX: row.posX, posY: row.posY },
      dropRow: row,
      gfx,
      label,
    });
  }

  private _onDropDelete(row: CardDrop) {
    // The row is gone, so the key can never be needed again.
    this.pendingPickups.delete(dropKey({ kind: 'card', id: row.dropId }));
    const entry = this.worldDrops.get(row.dropId);
    if (entry) {
      this.tweens.killTweensOf(entry.gfx);
      entry.gfx.destroy();
      entry.label.destroy();
      this.worldDrops.delete(row.dropId);
    }
  }

  // ── Item drops ───────────────────────────────────────────────────────────────

  private _onItemDropInsert(row: ItemDrop) {
    if (this._dropIsHere(row)) this._maybeShowHint('firstGearDrop');

    const gfx = this.add.graphics().setDepth(1);
    gfx.fillStyle(ITEM_DROP_COLOR, 0.9);
    gfx.fillCircle(row.posX, row.posY, 8);
    gfx.lineStyle(1.5, 0xffffff, 0.5);
    gfx.strokeCircle(row.posX, row.posY, 8);
    layOnGround(gfx, 0, 0);
    this.tweens.add({
      targets: gfx,
      alpha: { from: 0.5, to: 1.0 },
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    const at = worldToRender(row.posX, row.posY);
    const label = this.add
      .text(at.x, at.y - 18, 'F', {
        fontSize: '10px',
        color: '#ffffff',
        fontFamily: 'monospace',
        backgroundColor: '#00000099',
        padding: { x: 3, y: 1 },
      })
      .setOrigin(0.5)
      .setDepth(3)
      .setVisible(false);

    this.worldItemDrops.set(row.itemDropId, {
      drop: {
        kind: 'item',
        id: row.itemDropId,
        posX: row.posX,
        posY: row.posY,
      },
      dropRow: row,
      gfx,
      label,
    });
  }

  private _onItemDropDelete(row: ItemDrop) {
    // The row is gone, so the key can never be needed again.
    this.pendingPickups.delete(dropKey({ kind: 'item', id: row.itemDropId }));
    const entry = this.worldItemDrops.get(row.itemDropId);
    if (entry) {
      this.tweens.killTweensOf(entry.gfx);
      entry.gfx.destroy();
      entry.label.destroy();
      this.worldItemDrops.delete(row.itemDropId);
    }
  }

  // ── Proximity update ──────────────────────────────────────────────────────────

  private _updateProximity() {
    if (!this.localCharacter?.alive) return;

    const px = this.playerPos.x;
    const py = this.playerPos.y;

    // Spirit
    const sdx = px - SPIRIT_X;
    const sdy = py - SPIRIT_Y;
    const nearSpirit = sdx * sdx + sdy * sdy < SPIRIT_PROX_R * SPIRIT_PROX_R;
    if (nearSpirit !== this.nearSpirit) {
      this.nearSpirit = nearSpirit;
      this.collectionPanel.setNearSpirit(nearSpirit);
      this.spiritPanel.setNearSpirit(nearSpirit);
      this.spiritLabel.setVisible(nearSpirit);
      if (!nearSpirit) this.spiritPanel.close();
    }

    // Outside the transition block on purpose: `_maybeShowHint` says nothing
    // while the account row is still syncing, and on the transition alone a
    // player who reaches the spirit first would have to walk away and back to
    // be taught. Re-asked while standing there instead, which costs one
    // indexed lookup a frame and stops the first time it draws.
    if (nearSpirit) this._maybeShowHint('firstSpiritProximity');

    const closest = this._nearestDrop();
    for (const [id, { label }] of this.worldDrops) {
      label.setVisible(closest?.kind === 'card' && id === closest.id);
    }
    for (const [id, { label }] of this.worldItemDrops) {
      label.setVisible(closest?.kind === 'item' && id === closest.id);
    }
  }

  // ── Pickups ──────────────────────────────────────────────────────────────────

  private _nearestDrop(): Drop | null {
    // A generator over the stored `Drop`s: no array, no per-frame objects.
    const drops = function* (this: GameScene): Generator<Drop> {
      for (const { drop } of this.worldDrops.values()) yield drop;
      for (const { drop } of this.worldItemDrops.values()) yield drop;
    }.call(this);
    const { x, y } = this.playerPos;
    return nearestDrop(x, y, DROP_PICKUP_R, drops, this.pendingPickups);
  }

  private _pickUpNearest = realizes(
    SwTraceables.SW_083_A_PICKUP_IS_ANNOUNCED_WHEN_THE_SERVER_ANSWERS_ONE_REQUEST_PER_DROP,
    async () => {
      if (!this.localCharacter?.alive) return;
      const drop = this._nearestDrop();
      if (!drop) return;
      const isCard = drop.kind === 'card';

      // An item request already in flight holds the slot it is about to
      // take: its row only lands in `localItemInst` once the server answers.
      let pendingItems = 0;
      if (!isCard)
        for (const [id] of this.worldItemDrops)
          if (this.pendingPickups.has(dropKey({ kind: 'item', id })))
            pendingItems++;
      if (
        !isCard &&
        !hasRoomForOne(
          this._carriedItemCount() + pendingItems,
          this._bagSlots(),
        )
      ) {
        this._showToast('Bag is full — equip something, or buy a row');
        return;
      }

      // Read now: the drop's row is gone by the time the server has answered.
      const name = isCard
        ? this._cardDefs.get(this.worldDrops.get(drop.id)!.dropRow.cardDefId)
            ?.name
        : this._itemDefs.get(
            this.worldItemDrops.get(drop.id)!.dropRow.itemDefId,
          )?.name;
      try {
        const { pickupCard, pickupItem } = this.conn.reducers;
        await askOnce(this.pendingPickups, drop, () =>
          isCard
            ? pickupCard({ dropId: drop.id })
            : pickupItem({ dropId: drop.id }),
        );
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e);
        this._showToast(`${name ?? 'Drop'} not picked up: ${why}`);
        return;
      }
      // Still pending: the row may outlive the answer, and its delete handler
      // is what finally clears the key.
      this._showToast(
        isCard
          ? `Picked up: ${name ?? 'card'}`
          : `${name ?? 'Item'} added to bag`,
      );
      // The pickup rather than cardInstance.onInsert: startLife grants Ember
      // Strike as a card instance, which would teach the collection during the
      // opening, before a card has ever dropped.
      if (isCard) this._maybeShowHint('firstCardOwned');
    },
  );

  // ── Collection panel action handler ───────────────────────────────────────────

  private _onPanelAction(action: string, payload: Record<string, unknown>) {
    switch (action) {
      case 'equip':
        callReducer('equip_card', () =>
          this.conn.reducers.equipCard({
            cardInstanceId: payload.cardInstanceId as bigint,
            slotType: {
              tag:
                (payload.slotType as string) === 'active'
                  ? 'Active'
                  : 'Passive',
            },
            slotIndex: payload.slotIndex as number,
          }),
        );
        break;
      case 'unequip':
        callReducer('unequip_card', () =>
          this.conn.reducers.unequipCard({
            equippedCardId: payload.equippedCardId as bigint,
          }),
        );
        break;
      case 'attune':
      case 'unattune':
        callReducer('toggle_attune', () =>
          this.conn.reducers.toggleAttune({
            cardInstanceId: payload.cardInstanceId as bigint,
          }),
        );
        break;
      case 'sacrifice':
        callReducer('sacrifice_card', () =>
          this.conn.reducers.sacrificeCard({
            cardInstanceId: payload.cardInstanceId as bigint,
          }),
        );
        break;
      case 'equipItem':
        callReducer('equip_item', () =>
          this.conn.reducers.equipItem({
            itemInstanceId: payload.itemInstanceId as bigint,
            slot: { tag: payload.slot as any },
            slotOrdinal: payload.slotOrdinal as number,
          }),
        );
        break;
      case 'unequipItem':
        callReducer('unequip_item', () =>
          this.conn.reducers.unequipItem({
            equippedItemId: payload.equippedItemId as bigint,
          }),
        );
        break;
      case 'expandBag':
        // The binding takes an args object even with no arguments.
        callReducer('expand_bag', () => this.conn.reducers.expandBag({}));
        break;
      case 'browseSlot':
        this.inventoryPanel.openForSlot(payload.slot as string);
        break;
    }
  }

  // ── Token persistence ─────────────────────────────────────────────────────────

  /**
   * The store `main.ts` chose for this boot: the login server's session when
   * this build has one, the anonymous `localStorage` token when it does not.
   *
   * The fallback covers a scene built outside the normal boot — `preview.ts`
   * does exactly that — where there is no login flow and an anonymous token is
   * the only thing that could be meant.
   */
  private _tokenStore(): TokenStore {
    return (
      (this.registry.get(TOKEN_STORE_KEY) as TokenStore | undefined) ??
      anonymousTokenStore(localStorage)
    );
  }
}
