// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import Phaser from 'phaser';
import { GameScene } from './scenes/GameScene';
import { PrologueScene } from './scenes/PrologueScene';
import { TOKEN_STORE_KEY } from './auth/tokenStore';
import type { TokenStore } from './db';

/**
 * Starts the game with the token the player was signed in with.
 *
 * The store arrives as a parameter rather than being read here, because the
 * sign-in happens before this module is even awaited: the landing page loads
 * Phaser in the background, and only `main.ts` knows whether the exchange with
 * the login server succeeded.
 */
export function startGame(tokenStore: TokenStore): void {
  new Phaser.Game({
    type: Phaser.AUTO,
    // The tileset is 32 px pixel art scaled up in-world — keep it crisp.
    pixelArt: true,
    width: 1280,
    height: 720,
    backgroundColor: '#1a1a2e',
    audio: { noAudio: true },
    // GameScene first: it owns the connection, and launches Prologue on top.
    scene: [GameScene, PrologueScene],
    // preBoot rather than after construction: it is the one hook guaranteed to
    // run before any scene's `create`, which is where the store is read.
    callbacks: {
      preBoot: (game) => {
        game.registry.set(TOKEN_STORE_KEY, tokenStore);
      },
    },
  });
}
