// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * Development only: plays each active card's effect, and shows the game's art
 * under an adjustable projection. Served at /preview.html.
 */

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
import { dollPose, dollStack, facingOf, type DollManifest } from './playerDoll';
import {
  WORLD_VERTICAL_SCALE,
  groundDepth,
  renderToWorld,
  worldToRender,
} from './worldView';

const W = 1280;
const H = 640;
const TILE_SCALE = TILE_SIZE / SRC_TILE;
// World coordinates, far enough south that the map still fills the view at
// the strongest squash.
const X = W / 2;
const Y = H;
const PLAYER_R = 20;
const DOLL_Y = PLAYER_R - 30 * TILE_SCALE;
const DOLL_DIR = 'paperdoll/';
const ENEMY_R = 24;
const ENEMIES = [
  [X + 22, Y - 45],
  [X + 200, Y + 60],
  [X + 310, Y - 20],
  [X - 170, Y + 90],
  [X - 60, Y - 235],
];
/** Where each trunk meets the ground. */
const TREES = [
  [X - 50, Y - 25],
  [X - 215, Y + 150],
];
const PROJECTED = 0xffd54a;
const WORLD_SPACE = 0x4dd0e1;

const actives = cards.filter((card) => card.type === 'active');
// A circle first: its outline shows the projection most plainly.
let selected = actives.find((card) => card.shape === 'circle') ?? actives[0];

type Placeable = Phaser.GameObjects.GameObject &
  Phaser.GameObjects.Components.Transform &
  Phaser.GameObjects.Components.Depth;

const PreviewScene = realizes(
  ArchTraceables.ARCH_019_THE_EFFECT_PREVIEW_PAGE_RUNS_THE_GAMES_EFFECT_CODE_AND_NEVER_SHIPS,
  class PreviewScene extends Phaser.Scene {
    private area!: Phaser.GameObjects.Graphics;
    private warning!: Phaser.GameObjects.Graphics;
    private worldSpace!: Phaser.GameObjects.Graphics;
    private ground!: Phaser.Tilemaps.TilemapLayer;
    private player!: Phaser.GameObjects.Container;
    private enemies: Phaser.GameObjects.Graphics[] = [];
    private trees: Phaser.GameObjects.Image[] = [];

    preload() {
      this.load.image('ground', 'tiles/mountains-v6.png');
      this.load.image('outdoor', 'tiles/base_out_atlas.png');
      this.load.once(
        'filecomplete-json-doll-manifest',
        (_key: string, _type: string, manifest: DollManifest) => {
          for (const { file, cell } of dollStack([], 'male', manifest))
            this.load.spritesheet(DOLL_DIR + file, DOLL_DIR + file, {
              frameWidth: cell,
              frameHeight: cell,
            });
        },
      );
      this.load.json('doll-manifest', DOLL_DIR + 'manifest.json');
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
      this.ground = map
        .createLayer(0, tiles, 0, 0)!
        .setDepth(TERRAIN_DEPTH) as Phaser.Tilemaps.TilemapLayer;

      const manifest: DollManifest = this.cache.json.get('doll-manifest');
      const { row, col } = dollPose(
        {
          now: 0,
          diedAt: null,
          action: null,
          moving: null,
          lastFacing: facingOf(0, 1),
        },
        manifest.anims,
      );
      this.player = this.add.container(
        0,
        0,
        dollStack([], 'male', manifest).map(({ file }) =>
          this.add
            .sprite(0, DOLL_Y, DOLL_DIR + file, row * manifest.cols + col)
            .setScale(TILE_SCALE),
        ),
      );
      this.enemies = ENEMIES.map(() =>
        this.add.graphics().fillStyle(0x8b0000).fillCircle(0, 0, ENEMY_R),
      );
      // The 3x3-tile pine at column 24, row 15 of the atlas.
      this.textures
        .get('outdoor')
        .add('pine', 0, 24 * SRC_TILE, 15 * SRC_TILE, 96, 96);
      this.trees = TREES.map(() =>
        this.add
          .image(0, 0, 'outdoor', 'pine')
          .setOrigin(0.5, 1)
          .setScale(TILE_SCALE),
      );

      this.warning = this.add.graphics().setDepth(ENEMY_WARNING_DEPTH);
      this.warning.fillStyle(0xff2222, 0.12).fillCircle(X + 200, Y + 60, 150);
      this.warning
        .lineStyle(2, 0xff2222, 0.85)
        .strokeCircle(X + 200, Y + 60, 150);

      this.area = this.add.graphics().setDepth(4);
      this.worldSpace = this.add.graphics().setDepth(4);
      this.input.on('pointerdown', () => this.cast());
    }

    update() {
      const k = verticalScale();
      const player = worldToRender(X, Y, k);
      this.cameras.main.setScroll(0, player.y - H / 2);

      // Flat on the ground, so foreshortened. These draw in world coordinates.
      this.ground.setScale(TILE_SCALE, TILE_SCALE * k);
      this.warning.setScale(1, k).setVisible(warningBox.checked);
      this.area.setScale(1, k);

      // Upright, so only moved.
      this.stand(this.player, X, Y, PLAYER_R);
      ENEMIES.forEach(([x, y], i) =>
        this.stand(this.enemies[i], x, y, ENEMY_R),
      );
      TREES.forEach(([x, y], i) => this.stand(this.trees[i], x, y, 0));

      // The same drawing without the projection, laid over the player.
      this.worldSpace.setPosition(0, player.y - Y).setVisible(worldBox.checked);

      const aim = this.aim();
      this.drawGeometry(this.area, PROJECTED, aim);
      this.drawGeometry(this.worldSpace, WORLD_SPACE, aim);
    }

    /** `feet` is how far below its position the picture meets the ground. */
    private stand(object: Placeable, x: number, y: number, feet: number) {
      const k = verticalScale();
      const at = worldToRender(x, y, k);
      const contact = renderToWorld(at.x, at.y + feet, k);
      object.setPosition(at.x, at.y).setDepth(groundDepth(contact.y));
    }

    /** What the hit test compares: the cast's area and each enemy's body. */
    private drawGeometry(
      g: Phaser.GameObjects.Graphics,
      color: number,
      aim: number,
    ) {
      const { range, halfAngle } = SHAPE_GEOMETRY[selected.shape as CastShape];
      g.clear().lineStyle(2, color, 0.8).fillStyle(color, 0.45);
      strokeArea(g, X, Y, aim, range, halfAngle ?? Math.PI);
      for (const [x, y] of ENEMIES) {
        g.strokeCircle(x, y, ENEMY_R);
        if (this.hits(x, y, aim)) g.fillCircle(x, y, ENEMY_R);
      }
    }

    private hits(x: number, y: number, aim: number) {
      const shape = selected.shape as CastShape;
      const [nx, ny] = [Math.cos(aim), Math.sin(aim)];
      return shapeHitsCircle(shape, x, y, X, Y, nx, ny, ENEMY_R);
    }

    cast() {
      const { range, halfAngle } = SHAPE_GEOMETRY[selected.shape as CastShape];
      const aim = this.aim();
      const k = verticalScale();
      const before = new Set(this.children.list);
      playCastEffect(this, {
        slug: selected.slug,
        x: X,
        y: Y,
        aim,
        range,
        halfAngle: halfAngle ?? Math.PI,
      });
      // The effect module draws unprojected ground marks: foreshorten what it
      // added from out here, so the game's own drawing stays as it is.
      for (const added of this.children.list) {
        if (before.has(added)) continue;
        const mark = added as Phaser.GameObjects.Graphics;
        const at = worldToRender(mark.x, mark.y, k);
        mark.setPosition(at.x, at.y).setScale(1, k);
      }
      for (const [x, y] of ENEMIES) {
        if (!this.hits(x, y, aim)) continue;
        this.time.delayedCall(
          impactDelayMs(Math.hypot(x - X, y - Y), range),
          () => {
            const at = worldToRender(x, y, verticalScale());
            const color = cardColor(selected.slug);
            showHitFlash(this, at.x, at.y, ENEMY_R + 6, color);
          },
        );
      }
    }

    private aim() {
      const pointer = this.input.activePointer;
      // Before the mouse first moves over the stage, aim at the enemies.
      if (pointer.x === 0 && pointer.y === 0) return 0;
      const render = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      const world = renderToWorld(render.x, render.y, verticalScale());
      return Math.atan2(world.y - Y, world.x - X);
    }
  },
);

const warningBox = document.querySelector<HTMLInputElement>('#warning')!;
const worldBox = document.querySelector<HTMLInputElement>('#world')!;
const scaleSlider = document.querySelector<HTMLInputElement>('#vscale')!;
const scaleValue = document.querySelector('#vscale-value')!;
const verticalScale = () => scaleSlider.valueAsNumber;
const showScale = () => {
  scaleValue.textContent = verticalScale().toFixed(2);
};
const resetScale = () => {
  scaleSlider.value = String(WORLD_VERTICAL_SCALE);
  showScale();
};
scaleSlider.oninput = showScale;
document.querySelector<HTMLButtonElement>('#vscale-reset')!.onclick =
  resetScale;
resetScale();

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
  button.setAttribute('aria-pressed', String(card === selected));
  nav.append(button);
}
