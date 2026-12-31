// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import Phaser from 'phaser';
import {
  ATTACK_DEPTH,
  EFFECT_MS,
  THEMES,
  cardColor,
  effectOf,
  themeOf,
  type Mark,
} from './castEffects';

// `strokeArea` moved to castGeometry.ts, beside the hit test it has to agree
// with, so a unit test can reach it without loading Phaser. Re-exported here
// because GameScene and the preview page import it from this module.
import { strokeArea } from './castGeometry';
export { strokeArea };
import { WORLD_VERTICAL_SCALE, layOnGround, worldToRender } from './worldView';

function drawMark(g: Phaser.GameObjects.Graphics, mark: Mark) {
  const { color, alpha } = mark;
  if (alpha <= 0) return;
  switch (mark.kind) {
    case 'dot':
      g.fillStyle(color, alpha).fillCircle(mark.x, mark.y, mark.size);
      break;
    case 'chip': {
      const corner = (turn: number, length: number) =>
        new Phaser.Math.Vector2(mark.x, mark.y).add(
          new Phaser.Math.Vector2().setToPolar(
            mark.spin + turn,
            mark.size * length,
          ),
        );
      g.fillStyle(color, alpha).fillPoints(
        [corner(0, 1), corner(1.4, 0.7), corner(3, 0.9), corner(4.5, 0.6)],
        true,
      );
      break;
    }
    case 'glow':
      g.fillStyle(color, alpha);
      if (mark.to - mark.from >= 2 * Math.PI - 1e-6)
        g.fillCircle(0, 0, mark.radius);
      else g.slice(0, 0, mark.radius, mark.from, mark.to).fillPath();
      break;
    case 'band':
      g.lineStyle(mark.width, color, alpha);
      g.beginPath();
      g.arc(0, 0, mark.radius, mark.from, mark.to, false);
      g.strokePath();
      break;
    case 'streak': {
      const cos = Math.cos(mark.angle);
      const sin = Math.sin(mark.angle);
      g.lineStyle(mark.width, color, alpha);
      g.lineBetween(
        cos * mark.from,
        sin * mark.from,
        cos * mark.to,
        sin * mark.to,
      );
      break;
    }
  }
}

/** Positions and lengths are in world space; drawing projects them. */
export interface PlayedCast {
  slug: string;
  x: number;
  y: number;
  aim: number;
  range: number;
  halfAngle: number;
}

export function showOutline(
  scene: Phaser.Scene,
  cast: Omit<PlayedCast, 'slug'>,
  color: number,
  k: number = WORLD_VERTICAL_SCALE,
) {
  const outline = scene.add.graphics().setDepth(ATTACK_DEPTH);
  layOnGround(outline, 0, 0, k);
  outline.lineStyle(1.5, color, 0.75);
  strokeArea(outline, cast.x, cast.y, cast.aim, cast.range, cast.halfAngle);
  scene.tweens.add({
    targets: outline,
    alpha: 0,
    duration: 400,
    onComplete: () => outline.destroy(),
  });
}

/** Everything a card's cast draws on the ground. */
export function playCastEffect(
  scene: Phaser.Scene,
  cast: PlayedCast,
  k: number = WORLD_VERTICAL_SCALE,
) {
  showOutline(scene, cast, cardColor(cast.slug), k);

  const effect = effectOf(cast.slug);
  if (!effect) return;
  const g = scene.add.graphics().setDepth(ATTACK_DEPTH);
  layOnGround(g, cast.x, cast.y, k);
  scene.tweens.addCounter({
    from: 0,
    to: EFFECT_MS,
    duration: EFFECT_MS,
    onUpdate: (_tween, _target, _key, t) => {
      g.clear();
      for (const mark of effect(cast, t)) drawMark(g, mark);
    },
    onComplete: () => g.destroy(),
  });

  const theme = themeOf(cast.slug);
  if (theme && THEMES[theme].shakes) scene.cameras.main.shake(140, 0.004);
}

/** Marks a struck enemy: its upright body, so only the position is projected. */
export function showHitFlash(
  scene: Phaser.Scene,
  x: number,
  y: number,
  radius: number,
  color: number,
  k: number = WORLD_VERTICAL_SCALE,
) {
  const at = worldToRender(x, y, k);
  const flash = scene.add.graphics().setPosition(at.x, at.y).setDepth(1.5);
  flash.fillStyle(color, 0.7).fillCircle(0, 0, radius);
  scene.tweens.add({
    targets: flash,
    alpha: 0,
    duration: 350,
    ease: 'Quad.easeOut',
    onComplete: () => flash.destroy(),
  });
}
