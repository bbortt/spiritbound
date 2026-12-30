// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/** Development only: plays each active card's effect. Served at /preview.html. */

import Phaser from 'phaser';
import cards from '../../content/cards.json';
import { ArchTraceables, realizes } from '../../src/clew/traceables/clew';
import {
  ENEMY_WARNING_DEPTH,
  TERRAIN_DEPTH,
  cardColor,
  impactDelayMs,
} from './castEffects';
import { playCastEffect, showHitFlash, strokeArea } from './castEffectView';
import { SHAPE_GEOMETRY, shapeHitsCircle } from './castGeometry';
import type { CastShape } from './castGeometry';
import { SRC_TILE, TILE_SIZE, buildEntryZone } from './entryZone';

const W = 1280;
const H = 640;
const X = W / 2;
const Y = H / 2;
const ENEMY_R = 24;
const ENEMIES = [
  [X + 90, Y - 30],
  [X + 200, Y + 60],
  [X + 310, Y - 20],
  [X - 170, Y + 90],
];

const actives = cards.filter((card) => card.type === 'active');
let selected = actives[0];

const PreviewScene = realizes(
  ArchTraceables.ARCH_019_THE_EFFECT_PREVIEW_PAGE_RUNS_THE_GAMES_EFFECT_CODE_AND_NEVER_SHIPS,
  class PreviewScene extends Phaser.Scene {
    private area!: Phaser.GameObjects.Graphics;
    private warning!: Phaser.GameObjects.Graphics;

    preload() {
      this.load.image('ground', 'tiles/mountains-v6.png');
    }

    create() {
      const map = this.make.tilemap({
        data: buildEntryZone().ground,
        tileWidth: SRC_TILE,
        tileHeight: SRC_TILE,
      });
      const tiles = map.addTilesetImage(
        'ground',
        'ground',
        SRC_TILE,
        SRC_TILE,
      )!;
      map
        .createLayer(0, tiles, 0, 0)!
        .setScale(TILE_SIZE / SRC_TILE)
        .setDepth(TERRAIN_DEPTH);

      const bodies = this.add.graphics().setDepth(1);
      bodies.fillStyle(0x4488ff).fillCircle(X, Y, 20);
      bodies.fillStyle(0x8b0000);
      for (const [x, y] of ENEMIES) bodies.fillCircle(x, y, ENEMY_R);

      this.warning = this.add.graphics().setDepth(ENEMY_WARNING_DEPTH);
      this.warning.fillStyle(0xff2222, 0.12).fillCircle(X + 200, Y + 60, 150);
      this.warning
        .lineStyle(2, 0xff2222, 0.85)
        .strokeCircle(X + 200, Y + 60, 150);

      this.area = this.add.graphics().setDepth(4);
      this.input.on('pointerdown', () => this.cast());
    }

    update() {
      const { range, halfAngle } = SHAPE_GEOMETRY[selected.shape as CastShape];
      this.area.clear().lineStyle(1, 0xffffff, 0.35);
      strokeArea(this.area, X, Y, this.aim(), range, halfAngle ?? Math.PI);
      this.warning.setVisible(warningBox.checked);
    }

    cast() {
      const shape = selected.shape as CastShape;
      const { range, halfAngle } = SHAPE_GEOMETRY[shape];
      const aim = this.aim();
      playCastEffect(this, {
        slug: selected.slug,
        x: X,
        y: Y,
        aim,
        range,
        halfAngle: halfAngle ?? Math.PI,
      });
      const [nx, ny] = [Math.cos(aim), Math.sin(aim)];
      for (const [x, y] of ENEMIES) {
        if (!shapeHitsCircle(shape, x, y, X, Y, nx, ny, ENEMY_R)) continue;
        this.time.delayedCall(
          impactDelayMs(Math.hypot(x - X, y - Y), range),
          () => showHitFlash(this, x, y, ENEMY_R + 6, cardColor(selected.slug)),
        );
      }
    }

    private aim() {
      const { x, y } = this.input.activePointer;
      // Before the mouse first moves over the stage, aim at the enemies.
      return x === 0 && y === 0 ? 0 : Math.atan2(y - Y, x - X);
    }
  },
);

const warningBox = document.querySelector<HTMLInputElement>('#warning')!;
const scene = new PreviewScene('preview');
new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'stage',
  pixelArt: true,
  width: W,
  height: H,
  audio: { noAudio: true },
  scene,
});

const nav = document.querySelector('#cards')!;
for (const card of actives) {
  const button = document.createElement('button');
  button.textContent = `${card.name} (${card.theme}, ${card.shape})`;
  button.style.borderBottomColor = `#${cardColor(card.slug).toString(16).padStart(6, '0')}`;
  button.onclick = () => {
    selected = card;
    for (const other of Array.from(nav.children))
      other.setAttribute('aria-pressed', String(other === button));
    scene.cast();
  };
  nav.append(button);
}
nav.firstElementChild?.setAttribute('aria-pressed', 'true');
