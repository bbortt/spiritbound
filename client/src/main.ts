// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { bootAuth, isReturningFromLoginServer } from './auth/session';
import { showLoginScreen, hideLoginScreen } from './ui/LoginScreen';
import { showLanding } from './landing';
import { takeRestart } from './restart';

// Loaded behind the landing page, which would otherwise wait for Phaser.
const game = import('./game');
game.catch(() => {}); // reported on the click below

// "Is there a login server in this build", the one question the rest of this
// file asks about configuration. Deliberately not a separate boolean, matching
// `authConfig.ts`: there is no state where login is on and nothing to log in to.
const needsLogin = Boolean(import.meta.env.VITE_AUTH_ISSUER);

/**
 * Sign in, then start the game.
 *
 * The order matters: GameScene opens the connection in `create`, and a
 * connection opened without a token the server accepts is refused at the
 * handshake. Booting the game first would show the player a world that never
 * loads, and would mint an anonymous identity on every attempt.
 *
 * With no login server configured — every development build — `bootAuth`
 * returns immediately with the anonymous token store and nothing below
 * changes, so the button leads straight into the game.
 */
async function play(): Promise<void> {
  // Something has to stand between the landing page and the first frame. The
  // page removes itself on the click, and what follows it — the exchange with
  // the login server, and the download of the chunk Phaser is in — can both
  // take a while on a slow connection, leaving nothing drawn at all.
  showLoginScreen({
    headline: needsLogin ? 'Signing you in…' : 'Loading…',
  });

  const auth = await bootAuth(import.meta.env, { startedByPlayer: true });

  // A login screen or a redirect to the login server owns the page now —
  // including the message it put up itself, which must not be wiped here.
  if (auth.kind === 'halted') return;

  // Awaited before the message comes down, not after: hiding it first is what
  // leaves the blank page this is here to avoid.
  const { startGame } = await game;
  hideLoginScreen();
  startGame(auth.tokenStore);
}

// Nothing else on the page runs if `play` rejects — no Phaser, no login
// screen, no message — so a stored session that cannot be parsed used to leave
// a blank page that only clearing site data by hand could fix.
function _failed(error: unknown): void {
  console.error('[boot] failed:', error);
  showLoginScreen({
    headline: 'The game could not start',
    detail: error instanceof Error ? error.message : String(error),
    actionLabel: 'Try again',
    onAction: () => window.location.reload(),
  });
}

/**
 * Is this load a step in a start the player has already asked for?
 *
 * Two of them are: the way back from the login server, and the reload that
 * recovers from a stale token. Both follow a button this player has pressed,
 * and greeting them again would repeat it — in the first case over an
 * authorization code that is good for this load only.
 *
 * `needsLogin` guards the first, the same way `decideBoot` does: with no login
 * server in the build, a `?code=` in the address belongs to something else,
 * and acting on it would start the game for a visitor who never pressed
 * anything.
 */
function _alreadyStarted(): boolean {
  let restarting = false;
  try {
    restarting = takeRestart(window.sessionStorage);
  } catch (error) {
    // Site data blocked: touching `sessionStorage` throws. This runs before
    // anything is drawn and outside every `catch` below, so letting it through
    // would leave the visitor a blank page instead of a landing page.
    console.warn('[boot] session storage unavailable:', error);
  }
  if (restarting) return true;
  return needsLogin && isReturningFromLoginServer();
}

// A page restored from the back/forward cache runs no script again: a player
// who presses Begin again, is sent to the login server and then presses Back
// would be returned to the message that was on screen when they left, which
// has no button on it. Reloading hands them the landing page instead.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) window.location.reload();
});

if (_alreadyStarted()) {
  void play().catch(_failed);
} else {
  showLanding(() => {
    void play().catch(_failed);
  });
}
