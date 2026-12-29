// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import type { DamageSchool, EquipSlot } from './generated/types';
import type { EquippedItem } from './db';
import {
  ArchTraceables,
  SwTraceables,
  SysTraceables,
  concerns,
  realizes,
  type Realizes,
} from '../../src/clew/traceables/clew';

export type DollAnim = 'walk' | 'slash' | 'thrust' | 'spellcast' | 'hurt';

export interface DollSheet {
  file: string;
  z: number;
  cell: number;
}

/** `client/public/paperdoll/manifest.json`, written by tools/paperdoll. */
export type DollManifest = Realizes<
  ArchTraceables.ARCH_016_PAPER_DOLL_ART_IS_COMMITTED_BUILD_OUTPUT_COVERING_EVERY_ITEM,
  {
    cols: number;
    anims: Record<DollAnim, { row: number; frames: number; facings: number }>;
    bodies: Record<
      string,
      Record<string, { anims: DollAnim[]; sheets: DollSheet[] }>
    >;
  }
>;

// ── What is worn ──────────────────────────────────────────────────────────────

export interface WornItem {
  slug: string;
  slot: EquipSlot['tag'];
  ordinal: number;
}

/** The manifest's name for a worn item; one of a pair is `<slug>.<ordinal>`. */
function pieceName(item: WornItem): string {
  return item.slot === 'Ring' || item.slot === 'Earring'
    ? `${item.slug}.${item.ordinal}`
    : item.slug;
}

/**
 * What this one character wears, read out of the subscribed row cache.
 * `slugOf` resolves an equipped row's instance to its definition slug, which
 * is undefined while the definition that instance points at has not arrived.
 */
export const wornItems = realizes(
  SwTraceables.SW_077_DOLL_LAYERS_ARE_THE_BASE_BODY_PLUS_WORN_ITEMS_SORTED_BY_DEPTH,
  function wornItems(
    characterId: bigint,
    equipped: Iterable<EquippedItem>,
    slugOf: (itemInstanceId: bigint) => string | undefined,
  ): WornItem[] {
    const worn: WornItem[] = [];
    for (const row of equipped) {
      if (row.characterId !== characterId) continue;
      const slug = slugOf(row.itemInstanceId);
      if (slug)
        worn.push({ slug, slot: row.slot.tag, ordinal: row.slotOrdinal });
    }
    return worn;
  },
);

/** The sheets to draw, back to front. */
export const dollStack = realizes(
  SwTraceables.SW_077_DOLL_LAYERS_ARE_THE_BASE_BODY_PLUS_WORN_ITEMS_SORTED_BY_DEPTH,
  concerns(
    SysTraceables.SYS_018_WORN_GEAR_IS_VISIBLE_ON_THE_PLAYER_CHARACTER,
    function dollStack(
      worn: readonly WornItem[],
      body: string,
      manifest: DollManifest,
    ): DollSheet[] {
      const covered = new Set(worn.map((item) => item.slot));
      const base = ['body', 'head', 'hair'];
      if (!covered.has('Chest')) base.push('shirt');
      if (!covered.has('Legs')) base.push('shorts');

      const pieces = manifest.bodies[body];
      // The sort is stable, so listing the base first keeps it below an item
      // drawn at the same depth.
      return [...base, ...worn.map(pieceName)]
        .flatMap((name) => pieces[name]?.sheets ?? [])
        .sort((a, b) => a.z - b.z);
    },
  ),
);

/**
 * The outfit on screen. Rows only mark it stale; it is read back once a frame,
 * by when every row of a server transaction has landed, whatever their order.
 */
export const DollOutfit = realizes(
  SwTraceables.SW_079_A_DEAD_CHARACTER_KEEPS_ITS_OUTFIT_UNTIL_THE_NEXT_LIFE,
  class DollOutfit {
    private worn: WornItem[] = [];
    private stale = true;

    invalidate(): void {
      this.stale = true;
    }

    /** The new outfit, or undefined when what is drawn still stands. */
    refresh(
      alive: boolean,
      readWorn: () => WornItem[],
    ): WornItem[] | undefined {
      if (!alive || !this.stale) return undefined;
      this.stale = false;
      this.worn = readWorn();
      return this.worn;
    }
  },
);

export type DollOutfit = InstanceType<typeof DollOutfit>;

// ── What it is doing ──────────────────────────────────────────────────────────

const UP = 0;
const LEFT = 1;
const DOWN = 2;
const RIGHT = 3;
/** Facings in the row order of the sheets. */
export type Facing = typeof UP | typeof LEFT | typeof DOWN | typeof RIGHT;

export const ACTION_MS = 400;
const WALK_CYCLE_MS = 800;
const FALL_MS = 600;

export interface DollAction {
  anim: DollAnim;
  facing: Facing;
  startedAt: number;
}

export interface DollState {
  now: number;
  /** When the character died, or null while it lives. */
  diedAt: number | null;
  action: DollAction | null;
  /** The remaining way to the move target, or null when standing. */
  moving: { dx: number; dy: number } | null;
  lastFacing: Facing;
}

export function facingOf(dx: number, dy: number): Facing {
  if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? LEFT : RIGHT;
  return dy < 0 ? UP : DOWN;
}

/** How far from the destination still counts as arrived. */
const ARRIVE_RADIUS = 4;

export interface WalkStep {
  x: number;
  y: number;
  /** The remaining way to the destination, or null while standing. */
  moving: { dx: number; dy: number } | null;
}

/**
 * One frame of walking: advance toward `to` at `speed` px per second over
 * `deltaMs`, and hand back the remaining way the pose reads — so a character
 * walks to a stored destination instead of landing on it.
 */
export function stepToward(
  from: { x: number; y: number },
  to: { x: number; y: number },
  speed: number,
  deltaMs: number,
): WalkStep {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist <= ARRIVE_RADIUS) return { x: from.x, y: from.y, moving: null };
  const moving = { dx, dy };
  const step = speed * (deltaMs / 1000);
  if (step >= dist) return { x: to.x, y: to.y, moving };
  return {
    x: from.x + (dx / dist) * step,
    y: from.y + (dy / dist) * step,
    moving,
  };
}

const SW_078 =
  SwTraceables.SW_078_AN_ACTION_ANIMATION_OUTRANKS_WALKING_AND_FACES_THE_AIM;

/** The animation for a basic attack or a card of `school`. */
export const actionAnim = realizes(
  SW_078,
  function actionAnim(
    school: DamageSchool['tag'],
    mainHand: string | undefined,
    body: string,
    manifest: DollManifest,
  ): DollAnim {
    if (school === 'Magical') return 'spellcast';
    const art = mainHand && manifest.bodies[body][mainHand];
    return art && !art.anims.includes('slash') ? 'thrust' : 'slash';
  },
);

/** The sheet row and column every layer shows, and the facing to remember. */
export const dollPose = realizes(
  SW_078,
  function dollPose(
    state: DollState,
    anims: DollManifest['anims'],
  ): { facing: Facing; row: number; col: number } {
    const { now, diedAt, action, moving, lastFacing } = state;
    if (diedAt !== null) {
      const { row, frames } = anims.hurt;
      const col = Math.floor(((now - diedAt) / FALL_MS) * frames);
      return { facing: lastFacing, row, col: Math.min(col, frames - 1) };
    }
    if (action && now - action.startedAt < ACTION_MS) {
      const { row, frames } = anims[action.anim];
      const col = Math.floor(((now - action.startedAt) / ACTION_MS) * frames);
      return { facing: action.facing, row: row + action.facing, col };
    }
    const facing = moving ? facingOf(moving.dx, moving.dy) : lastFacing;
    // Column 0 is the standing pose; the stride is the rest of the row.
    const stride = anims.walk.frames - 1;
    const step = Math.floor(((now % WALK_CYCLE_MS) / WALK_CYCLE_MS) * stride);
    return {
      facing,
      row: anims.walk.row + facing,
      col: moving ? 1 + step : 0,
    };
  },
);

// ── What is loaded ────────────────────────────────────────────────────────────

/** Requests each sheet once, the first time something wears it. */
export const DollSheetCache = realizes(
  ArchTraceables.ARCH_017_A_DOLL_SHEET_LOADS_WHEN_FIRST_WORN_NOT_AT_STARTUP,
  class DollSheetCache {
    private readonly requested = new Set<string>();
    private readonly loaded = new Set<string>();
    private readonly request: (sheet: DollSheet) => void;

    constructor(request: (sheet: DollSheet) => void) {
      this.request = request;
    }

    markLoaded(file: string): void {
      this.loaded.add(file);
    }

    /** The sheets that can be drawn now; the others are requested, or failed. */
    ready(sheets: readonly DollSheet[]): DollSheet[] {
      for (const sheet of sheets) {
        if (this.requested.has(sheet.file)) continue;
        this.requested.add(sheet.file);
        this.request(sheet);
      }
      return sheets.filter((sheet) => this.loaded.has(sheet.file));
    }
  },
);
export type DollSheetCache = InstanceType<typeof DollSheetCache>;
