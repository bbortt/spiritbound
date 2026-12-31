// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import type {
  ItemDefinition,
  ItemInstance,
  EquippedItem,
  StatBlock,
} from '../db';
import { decideEquipAction } from '../equipDecision';
import { BAG_COLUMNS, INVENTORY_CONFIG, decideExpand } from '../bagRows';

const RARITY_COLOR: Record<string, string> = {
  Common: '#aaaaaa',
  Uncommon: '#44cc44',
  Rare: '#4488ff',
  Epic: '#cc44ff',
  Legendary: '#ffcc00',
};

const ARMOR_TINT: Record<string, string> = {
  Cloth: '#a066ff',
  Chain: '#22cccc',
  Plate: '#999999',
};

const SLOT_ICON: Record<string, string> = {
  Head: '🪖',
  Chest: '🛡',
  Hands: '🧤',
  Legs: '👖',
  Boots: '👢',
  MainHand: '⚔',
  OffHand: '🔯',
  Necklace: '📿',
  Ring: '💍',
  Earring: '💎',
};

// Rate-like stats read as "multiplier delta" — shown as a percentage of the delta.
const PERCENT_STATS = new Set<keyof StatBlock>([
  'moveSpeed',
  'attackSpeed',
  'castingSpeed',
  'physicalCrit',
  'magicCrit',
  'evasion',
  'parry',
  'block',
  'magicResist',
  'healingBoost',
  'threatModifier',
]);

const STAT_LABEL: Record<keyof StatBlock, string> = {
  power: 'Power',
  knowledge: 'Knowledge',
  health: 'Health',
  will: 'Will',
  agility: 'Agility',
  precision: 'Precision',
  maxHp: 'Max HP',
  hpRegen: 'HP Regen',
  maxMp: 'Max MP',
  mpRegen: 'MP Regen',
  moveSpeed: 'Move Speed',
  weaponDamage: 'Weapon Dmg',
  physicalAttack: 'Phys Atk',
  magicAttack: 'Mag Atk',
  attackSpeed: 'Atk Speed',
  castingSpeed: 'Cast Speed',
  physicalCrit: 'Phys Crit',
  magicCrit: 'Mag Crit',
  accuracy: 'Accuracy',
  magicAccuracy: 'Mag Accuracy',
  healingBoost: 'Healing',
  threatModifier: 'Threat',
  physicalDef: 'Phys Def',
  magicDef: 'Mag Def',
  evasion: 'Evasion',
  parry: 'Parry',
  block: 'Block',
  magicResist: 'Mag Resist',
};

// Priority order for picking the single "key stat" shown on a bag cell.
const PREVIEW_PRIORITY: (keyof StatBlock)[] = [
  'weaponDamage',
  'physicalAttack',
  'magicAttack',
  'physicalDef',
  'magicDef',
  'maxHp',
  'maxMp',
  'evasion',
  'moveSpeed',
  'healingBoost',
  'magicResist',
  'accuracy',
  'magicAccuracy',
  'physicalCrit',
  'magicCrit',
  'attackSpeed',
  'castingSpeed',
  'parry',
  'block',
  'hpRegen',
  'mpRegen',
  'power',
  'knowledge',
  'health',
  'will',
  'agility',
  'precision',
];

function fmtStat(key: keyof StatBlock, value: number): string {
  const sign = value >= 0 ? '+' : '';
  if (PERCENT_STATS.has(key)) return `${sign}${Math.round(value * 100)}%`;
  if (Number.isInteger(value)) return `${sign}${value}`;
  return `${sign}${value.toFixed(1)}`;
}

function nonZeroStats(stats: StatBlock): [keyof StatBlock, number][] {
  return (Object.keys(stats) as (keyof StatBlock)[])
    .filter((k) => stats[k] !== 0)
    .map((k) => [k, stats[k]]);
}

function rarityTag(v: unknown): string {
  return String((v as any)?.tag ?? v);
}

// Base .sb-panel/.sb-grid rules are shared with CollectionPanel (same #sb-panel-css id,
// injected idempotently by whichever panel constructs first) — only the left-slide
// variant and item-specific classes are unique to this file.
const BASE_CSS = `
.sb-panel {
  position: fixed;
  top: 0; right: -420px;
  width: 400px; height: 100vh;
  background: rgba(10,10,20,0.96);
  border-left: 1px solid #333;
  color: #ccc;
  font-family: 'Segoe UI', sans-serif;
  font-size: 13px;
  overflow-y: auto;
  transition: right 0.25s ease, left 0.25s ease;
  z-index: 1000;
  box-sizing: border-box;
  padding: 12px;
  user-select: none;
}
.sb-panel.open { right: 0; }
/* minmax(0, 1fr) rather than 1fr: a grid item's default min-width is its
   content, so one unbreakable item name widens its whole track and the row
   grows past the panel it sits in. The zero floor lets the track shrink and
   the cell clip instead. */
.sb-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 4px;
}
`;

const CSS = `
.sb-panel.from-left { left: -420px; right: auto; border-left: none; border-right: 1px solid #333; }
.sb-panel.from-left.open { left: 0; }
.sb-item-cell {
  width: 100%; min-width: 0; aspect-ratio: 3/4;
  border: 2px solid #333; border-radius: 4px;
  display: flex; flex-direction: column; align-items: center; justify-content: space-between;
  font-size: 9px; text-align: center; padding: 4px; cursor: pointer;
  background: #111; position: relative; overflow: hidden;
  box-sizing: border-box;
}
/* Every child is inside a cell that may be narrower than its text: wrap mid-word
   rather than let one long name set the width, and keep the badges off the name. */
.sb-item-cell > * { max-width: 100%; min-width: 0; overflow-wrap: anywhere; }
.sb-item-cell:hover { border-color: #fff; }
/* An inline style carries each item's rarity border, which a class cannot
   override, so the equipped mark is drawn outside the border box: a solid ring
   plus a glow, which reads at a glance where a one-pixel tint did not. */
.sb-item-cell.equipped {
  outline: 2px solid #ffcc00;
  outline-offset: -1px;
  box-shadow: 0 0 0 1px #ffcc0055, inset 0 0 12px #ffcc0022;
}
.sb-item-icon { font-size: 16px; }
/* Two lines, then clipped: a third line would push the stat preview and the
   badges out of a cell whose height is fixed by its aspect ratio. */
.sb-item-name {
  font-size: 9px; line-height: 1.2; font-weight: 600;
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
  overflow: hidden;
}
.sb-item-stat { font-size: 9px; color: #9f9; }
.sb-armor-badge {
  position: absolute; top: 2px; left: 2px;
  width: 10px; height: 10px; border-radius: 50%;
}
.sb-equipped-badge {
  position: absolute; bottom: 2px; right: 2px;
  font-size: 7px; padding: 1px 3px; border-radius: 2px;
  background: #ffcc00; color: #1a1500; border: 1px solid #ffcc00;
  font-weight: 700; letter-spacing: 0.2px;
}
.sb-item-cell.locked { opacity: 0.45; cursor: not-allowed; }
.sb-locked-badge {
  position: absolute; bottom: 2px; right: 2px;
  font-size: 7px; padding: 1px 3px; border-radius: 2px;
  background: #cc555533; color: #cc8888; border: 1px solid #cc555588;
}
.sb-hover-tooltip {
  position: fixed; z-index: 1100; max-width: 240px;
  padding: 8px 10px; border-radius: 4px;
  background: #0d0d18; border: 1px solid #444;
  font-size: 11px; line-height: 1.6; color: #ccc;
  pointer-events: none;
}
.sb-hover-tooltip .sb-tooltip-title { font-size: 13px; font-weight: 700; margin-bottom: 2px; }
.sb-hover-tooltip .sb-tooltip-flavor { font-style: italic; color: #888; margin-top: 4px; }
.sb-hover-tooltip .sb-tooltip-death { color: #cc5555; opacity: 0.85; margin-top: 4px; }
.sb-empty-note { color: #666; font-size: 11px; text-align: center; padding: 12px 4px; }
.sb-filter-chip {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 11px; color: #ffcc00; background: #ffcc0018;
  border: 1px solid #ffcc0055; border-radius: 10px;
  padding: 3px 10px; margin-bottom: 10px; cursor: pointer;
}
.sb-filter-chip:hover { background: #ffcc0030; }

/* Own column count rather than .sb-grid's, because that rule is shared with the
   card collection and a bag row's width is not the collection's business. */
.sb-grid.sb-bag-grid {
  grid-template-columns: repeat(${BAG_COLUMNS}, minmax(0, 1fr));
}
.sb-slot-empty {
  width: 100%; min-width: 0; aspect-ratio: 3/4;
  border: 2px dashed #2a2a33; border-radius: 4px;
  background: #0b0b12;
  box-sizing: border-box;
}
.sb-bag-expand {
  display: block; width: 100%; margin-top: 10px;
  font-family: 'Segoe UI', sans-serif; font-size: 11px;
  padding: 7px 10px; border-radius: 4px; cursor: pointer;
  background: #ffcc0018; color: #ffcc00; border: 1px solid #ffcc0055;
}
.sb-bag-expand:hover { background: #ffcc0030; }
.sb-bag-expand.disabled {
  background: #15151c; color: #666; border-color: #2a2a33; cursor: not-allowed;
}
.sb-bag-expand .sb-expand-why { display: block; color: #888; margin-top: 2px; }
`;

export class InventoryPanel {
  private panel: HTMLDivElement;
  private tooltip: HTMLDivElement;
  private _open = false;
  private _slotFilter: string | null = null;

  private _defs = new Map<bigint, ItemDefinition>();
  private _instances = new Map<bigint, ItemInstance>();
  private _equipped = new Map<bigint, EquippedItem>(); // key = equippedItemId
  private _characterLevel = 1;
  private _bagSlots = INVENTORY_CONFIG.startRows * INVENTORY_CONFIG.slotsPerRow;
  private _marks = 0n;

  constructor() {
    if (!document.getElementById('sb-panel-css')) {
      const style = document.createElement('style');
      style.id = 'sb-panel-css';
      style.textContent = BASE_CSS;
      document.head.appendChild(style);
    }
    if (!document.getElementById('sb-inventory-css')) {
      const style = document.createElement('style');
      style.id = 'sb-inventory-css';
      style.textContent = CSS;
      document.head.appendChild(style);
    }

    this.panel = document.createElement('div');
    this.panel.id = 'sb-inventory-panel';
    this.panel.className = 'sb-panel from-left';
    document.body.appendChild(this.panel);

    this.tooltip = document.createElement('div');
    this.tooltip.className = 'sb-hover-tooltip';
    this.tooltip.style.display = 'none';
    document.body.appendChild(this.tooltip);

    this._render();
  }

  open() {
    this._open = true;
    this.panel.classList.add('open');
  }
  close() {
    this._open = false;
    this.panel.classList.remove('open');
    this._hideTooltip();
  }

  /** Normal I-key toggle — always shows the whole bag. */
  toggle() {
    if (this._open) {
      this.close();
      return;
    }
    this._slotFilter = null;
    this.open();
    this._render();
  }

  /** Opened from the character sheet by clicking an empty slot — bag pre-filtered to that slot. */
  openForSlot(slotTag: string) {
    this._slotFilter = slotTag;
    this.open();
    this._render();
  }

  isOpen() {
    return this._open;
  }

  /**
   * The level the min-level gate is checked against; mirrors the server's.
   * Guarded because the character row updates on every move and every enemy
   * tick, and only a level change can alter what this panel renders.
   */
  setCharacterLevel(level: number) {
    if (level === this._characterLevel) return;
    this._characterLevel = level;
    this._render();
  }

  /**
   * The bag's size and the purse that widens it, from the same character row.
   * Guarded for the same reason the level is: that row updates on every move
   * and every enemy tick, and only these two can change what the footer reads.
   */
  setBagSlots(slots: number) {
    if (slots === this._bagSlots) return;
    this._bagSlots = slots;
    this._render();
  }

  setMarks(marks: bigint) {
    if (marks === this._marks) return;
    this._marks = marks;
    this._render();
  }

  // ── Table callbacks ────────────────────────────────────────────────────────

  onItemDefRow(def: ItemDefinition) {
    this._defs.set(def.itemDefId, def);
    this._render();
  }

  onInstanceInsert(row: ItemInstance) {
    this._instances.set(row.itemInstanceId, row);
    this._render();
  }

  onInstanceDelete(row: ItemInstance) {
    this._instances.delete(row.itemInstanceId);
    this._render();
  }

  onEquippedInsert(row: EquippedItem) {
    this._equipped.set(row.equippedItemId, row);
    this._render();
  }

  onEquippedDelete(row: EquippedItem) {
    this._equipped.delete(row.equippedItemId);
    this._render();
  }

  /** Fully replace the visible bag — called when the local character changes (new life). */
  reset(instances: ItemInstance[], equipped: EquippedItem[]) {
    this._instances = new Map(instances.map((i) => [i.itemInstanceId, i]));
    this._equipped = new Map(equipped.map((e) => [e.equippedItemId, e]));
    this._render();
  }

  // ── Rendering ──────────────────────────────────────────────────────────────

  private _equippedInstanceIds(): Set<bigint> {
    return new Set([...this._equipped.values()].map((e) => e.itemInstanceId));
  }

  private _render() {
    // Every cell is rebuilt below, so a tooltip opened on one of them is
    // anchored to an element that is about to be detached and will never fire
    // its `mouseleave`. Any table callback can land mid-hover.
    // shortcut: a re-render under a still cursor blanks the tooltip until the
    // pointer leaves and re-enters, because the replacement cell fires no
    // `mouseenter`. Recoverable, unlike the tooltip it would otherwise pin
    // open forever; re-anchor by remembered item id if that ever grates.
    this._hideTooltip();

    const equippedIds = this._equippedInstanceIds();
    const allItems = [...this._instances.values()];

    // Worn gear is still an instance but is on the body, not in the bag: the
    // server counts capacity the same way, so the two cannot disagree about
    // whether the bag is full, and the grid cannot draw more cells than the
    // header's own denominator.
    //
    // The slot-filtered view does show the worn occupant, because the question
    // it answers — "what could go in this slot" — is the one case where what
    // you would be replacing belongs on screen.
    const items = this._slotFilter
      ? allItems.filter((i) => {
          const def = this._defs.get(i.itemDefId);
          return def?.slot && rarityTag(def.slot) === this._slotFilter;
        })
      : allItems.filter((i) => !equippedIds.has(i.itemInstanceId));

    const carried = allItems.filter(
      (i) => !equippedIds.has(i.itemInstanceId),
    ).length;

    // Placeholders only in the unfiltered view: a filtered bag is a question
    // about what you own, not about how much room is left. Clamped rather than
    // subtracted blind, because unequipping into a full bag is allowed to take
    // it over capacity (see index.ts#unequipItem).
    const emptySlots = this._slotFilter
      ? 0
      : Math.max(0, this._bagSlots - items.length);

    this.panel.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">
        <span style="font-size:15px;font-weight:700;color:#fff">Bag (${carried}/${this._bagSlots})</span>
        <span style="cursor:pointer;color:#888;font-size:18px" id="sb-inv-close">✕</span>
      </div>
      ${
        this._slotFilter
          ? `<div class="sb-filter-chip" id="sb-inv-clear-filter">Showing: ${this._slotFilter} · Show All ✕</div>`
          : ''
      }
      ${
        items.length === 0
          ? `<div class="sb-empty-note">${
              this._slotFilter
                ? `No ${this._slotFilter} items in your bag.`
                : 'Nothing in your bag yet. Kill enemies for a chance at gear.'
            }</div>`
          : ''
      }
      ${
        items.length === 0 && emptySlots === 0
          ? ''
          : `<div class="sb-grid sb-bag-grid">${items
              .map((i) => this._renderCell(i, equippedIds))
              .join('')}${'<div class="sb-slot-empty"></div>'.repeat(
              emptySlots,
            )}</div>`
      }
      ${this._slotFilter ? '' : this._renderExpand()}
    `;

    this.panel
      .querySelector('#sb-inv-close')
      ?.addEventListener('click', () => this.close());
    this.panel
      .querySelector('#sb-inv-clear-filter')
      ?.addEventListener('click', () => {
        this._slotFilter = null;
        this._render();
      });
    this.panel
      .querySelector('#sb-inv-expand')
      ?.addEventListener('click', () => {
        if (
          decideExpand(this._bagSlots, this._marks, INVENTORY_CONFIG).kind ===
          'expand'
        )
          this._emit('expandBag', {});
      });
    this._attachCellListeners();
  }

  /**
   * The expand footer, priced and enabled by the same decision the reducer
   * makes, so the button cannot offer a row the server would refuse.
   */
  private _renderExpand(): string {
    const decision = decideExpand(
      this._bagSlots,
      this._marks,
      INVENTORY_CONFIG,
    );
    switch (decision.kind) {
      case 'atMax':
        return `<div class="sb-bag-expand disabled">Bag fully expanded
          <span class="sb-expand-why">${INVENTORY_CONFIG.maxRows} rows, the most a bag holds</span></div>`;
      case 'tooPoor':
        return `<div class="sb-bag-expand disabled">Add a row — ${decision.cost} Marks
          <span class="sb-expand-why">You have ${this._marks}</span></div>`;
      case 'expand':
        return `<div class="sb-bag-expand" id="sb-inv-expand">Add a row — ${decision.cost} Marks
          <span class="sb-expand-why">You have ${this._marks}</span></div>`;
    }
  }

  private _renderCell(inst: ItemInstance, equippedIds: Set<bigint>): string {
    const def = this._defs.get(inst.itemDefId);
    if (!def) return '';
    const rarity = rarityTag(def.rarity);
    const color = RARITY_COLOR[rarity] ?? '#aaa';
    const armor = def.armorWeight ? rarityTag(def.armorWeight) : null;
    const slotTag = def.slot ? rarityTag(def.slot) : null;
    const icon = slotTag ? (SLOT_ICON[slotTag] ?? '❔') : '❔';
    const isEquip = equippedIds.has(inst.itemInstanceId);

    const stats = nonZeroStats(def.statModifiers);
    const preview = PREVIEW_PRIORITY.map((k) =>
      stats.find(([sk]) => sk === k),
    ).find((s): s is [keyof StatBlock, number] => !!s);
    const previewText = preview
      ? `${fmtStat(preview[0], preview[1])} ${STAT_LABEL[preview[0]].toLowerCase()}`
      : '';

    // Asking the same decision the click will ask, so a locked cell and a
    // refused click can never disagree.
    const locked = this._decide(inst.itemInstanceId, def)?.kind === 'blocked';

    return `<div class="sb-item-cell${isEquip ? ' equipped' : ''}${locked ? ' locked' : ''}"
                 data-iid="${inst.itemInstanceId}"
                 style="border-color:${color}88;background:${color}11">
      ${armor ? `<div class="sb-armor-badge" style="background:${ARMOR_TINT[armor] ?? '#666'}"></div>` : ''}
      <div class="sb-item-icon">${icon}</div>
      <div class="sb-item-name" style="color:${color}">${def.name}</div>
      <div class="sb-item-stat">${previewText}</div>
      ${isEquip ? `<div class="sb-equipped-badge">Equipped</div>` : ''}
      ${locked ? `<div class="sb-locked-badge">🔒 Lv ${def.minLevel}</div>` : ''}
    </div>`;
  }

  private _renderTooltip(inst: ItemInstance): string {
    const def = this._defs.get(inst.itemDefId);
    if (!def) return '';
    const rarity = rarityTag(def.rarity);
    const color = RARITY_COLOR[rarity] ?? '#aaa';
    const armor = def.armorWeight ? rarityTag(def.armorWeight) : null;
    const slotTag = def.slot ? rarityTag(def.slot) : null;
    const stats = nonZeroStats(def.statModifiers);
    return `
      <div class="sb-tooltip-title" style="color:${color}">${def.name}</div>
      <div>${rarity}${slotTag ? ` · ${slotTag}` : ''}${armor ? ` · ${armor}` : ''}${def.minLevel > 1 ? ` · Min Lv: ${def.minLevel}` : ''}</div>
      ${stats.map(([k, v]) => `<div>${STAT_LABEL[k]}: ${fmtStat(k, v)}</div>`).join('')}
      <div class="sb-tooltip-flavor">${def.flavor}</div>
      <div class="sb-tooltip-death">Lost on death</div>
    `;
  }

  private _hideTooltip() {
    this.tooltip.style.display = 'none';
  }

  // ── Event delegation ───────────────────────────────────────────────────────

  private _attachCellListeners() {
    this.panel.querySelectorAll<HTMLElement>('[data-iid]').forEach((el) => {
      const iid = BigInt(el.dataset.iid!);

      el.addEventListener('mouseenter', () => {
        const inst = this._instances.get(iid);
        if (!inst) return;
        this.tooltip.innerHTML = this._renderTooltip(inst);
        const rect = el.getBoundingClientRect();
        this.tooltip.style.left = `${rect.right + 8}px`;
        this.tooltip.style.top = `${rect.top}px`;
        this.tooltip.style.display = 'block';
      });
      el.addEventListener('mouseleave', () => this._hideTooltip());
      el.addEventListener('click', () => this._handleClick(iid));
    });
  }

  /** Null when the definition has no slot, i.e. the item is not equippable. */
  private _decide(itemInstanceId: bigint, def: ItemDefinition) {
    if (!def.slot) return null;
    const slotTag = rarityTag(def.slot);
    return decideEquipAction(
      itemInstanceId,
      slotTag,
      slotTag === 'Ring' || slotTag === 'Earring',
      [...this._equipped.values()],
      this._characterLevel,
      def.minLevel,
    );
  }

  private _handleClick(itemInstanceId: bigint) {
    const inst = this._instances.get(itemInstanceId);
    const def = inst ? this._defs.get(inst.itemDefId) : null;
    if (!inst || !def) return;
    const decision = this._decide(itemInstanceId, def);
    if (!decision) return;
    switch (decision.kind) {
      case 'blocked':
        return;
      case 'unequip':
        if (confirm(`Unequip ${def.name}?`)) {
          this._emit('unequipItem', {
            equippedItemId: decision.equippedItemId,
          });
        }
        return;
      case 'equip':
        this._equip(itemInstanceId, decision.slot, decision.slotOrdinal);
        return;
      case 'replace':
        this._confirmReplace(decision.occupant, () =>
          this._equip(itemInstanceId, decision.slot, decision.slotOrdinal),
        );
        return;
    }
  }

  private _confirmReplace(occupant: EquippedItem, onConfirm: () => void) {
    const curInst = this._instances.get(occupant.itemInstanceId);
    const curDef = curInst ? this._defs.get(curInst.itemDefId) : null;
    if (confirm(`Replace ${curDef?.name ?? 'equipped item'}?`)) onConfirm();
  }

  private _equip(itemInstanceId: bigint, slot: string, slotOrdinal: number) {
    this._emit('equipItem', { itemInstanceId, slot, slotOrdinal });
  }

  // ── Simple event bus ───────────────────────────────────────────────────────

  onAction?: (action: string, payload: Record<string, unknown>) => void;

  private _emit(action: string, payload: Record<string, unknown>) {
    this.onAction?.(action, payload);
  }
}
