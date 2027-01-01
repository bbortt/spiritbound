// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * ui/LoginScreen.ts — the full-page panel shown instead of, or on top of, the
 * game when there is no usable session.
 *
 * Deliberately a DOM overlay rather than a Phaser scene: it has to be able to
 * appear before the game boots, and it has to be able to cover a game that is
 * already running when a live connection is refused. A scene can do neither.
 *
 * Styled inline, because this is the one screen that must render correctly
 * when nothing else has loaded.
 */

const OVERLAY_ID = 'sb-login-screen';

export type LoginScreenOptions = {
  readonly headline: string;
  readonly detail?: string;
  /** Omitted when there is nothing the player can usefully do. */
  readonly actionLabel?: string;
  readonly onAction?: () => void;
};

function _style(element: HTMLElement, styles: Record<string, string>): void {
  for (const [property, value] of Object.entries(styles)) {
    element.style.setProperty(property, value);
  }
}

export function hideLoginScreen(): void {
  document.getElementById(OVERLAY_ID)?.remove();
}

export function showLoginScreen(options: LoginScreenOptions): void {
  hideLoginScreen();

  const overlay = document.createElement('div');
  overlay.id = OVERLAY_ID;
  // Covers the canvas rather than replacing it: a refused connection leaves a
  // game already running underneath, and tearing it down here would lose
  // whatever it is still holding.
  _style(overlay, {
    position: 'fixed',
    inset: '0',
    display: 'flex',
    'flex-direction': 'column',
    'align-items': 'center',
    'justify-content': 'center',
    gap: '1.25rem',
    padding: '2rem',
    'text-align': 'center',
    background: '#1a1a2e',
    color: '#e8e8f0',
    font: '16px/1.5 system-ui, sans-serif',
    'z-index': '1000',
  });

  const headline = document.createElement('h1');
  headline.textContent = options.headline;
  _style(headline, {
    margin: '0',
    'font-size': '1.75rem',
    'font-weight': '600',
    'letter-spacing': '0.02em',
  });
  overlay.append(headline);

  if (options.detail !== undefined && options.detail !== '') {
    const detail = document.createElement('p');
    detail.textContent = options.detail;
    _style(detail, {
      margin: '0',
      'max-width': '38rem',
      color: '#a8a8c0',
    });
    overlay.append(detail);
  }

  if (options.actionLabel !== undefined && options.onAction !== undefined) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = options.actionLabel;
    _style(button, {
      padding: '0.75rem 1.75rem',
      border: '1px solid #4a4a7a',
      'border-radius': '0.375rem',
      background: '#2a2a4e',
      color: '#e8e8f0',
      font: 'inherit',
      'font-weight': '600',
      cursor: 'pointer',
    });
    button.addEventListener('click', options.onAction);
    overlay.append(button);
    // So a player who never touches the mouse can still get in.
    queueMicrotask(() => button.focus());
  }

  document.body.append(overlay);
}
