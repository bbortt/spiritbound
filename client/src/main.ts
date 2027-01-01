// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import Phaser from 'phaser';
import { GameScene } from './scenes/GameScene';
import { PrologueScene } from './scenes/PrologueScene';
import { bootAuth } from './auth/session';
import { showLoginScreen } from './ui/LoginScreen';
import { TOKEN_STORE_KEY } from './auth/tokenStore';

/**
 * Sign in first, then start the game.
 *
 * The order matters: GameScene opens the connection in `create`, and a
 * connection opened without a token the server accepts is refused at the
 * handshake. Booting the game first would show the player a world that never
 * loads, and would mint an anonymous identity on every attempt.
 *
 * With no login server configured — every development build — `bootAuth`
 * returns immediately with the anonymous token store and nothing below
 * changes.
 */
async function boot(): Promise<void> {
  const auth = await bootAuth(import.meta.env);

  // A login screen or a redirect to the login server owns the page now.
  if (auth.kind === 'halted') return;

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
        game.registry.set(TOKEN_STORE_KEY, auth.tokenStore);
      },
    },
  });
}

// Nothing else on the page runs if `boot` rejects — no Phaser, no login
// screen, no message — so a stored session that cannot be parsed used to leave
// a blank page that only clearing site data by hand could fix.
void boot().catch((error) => {
  console.error('[boot] failed:', error);
  showLoginScreen({
    headline: 'The game could not start',
    detail: error instanceof Error ? error.message : String(error),
    actionLabel: 'Try again',
    onAction: () => window.location.reload(),
  });
});
