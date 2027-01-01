// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import type { TutorialHint } from '../tutorialHints';
import { realizes, SwTraceables } from '../../../src/clew/traceables/clew';

const CSS = `
.sb-hints {
  position: fixed; z-index: 900; width: 332px; box-sizing: border-box;
  padding: 6px; overflow-y: auto; pointer-events: none;
  display: flex; flex-direction: column; gap: 20px;
}
.sb-hint {
  flex: none; padding: 14px 16px; pointer-events: auto; user-select: none;
  background: #17131f; color: #e8e4d8; font: 13px/1.55 monospace;
  border: 2px solid #7a5a1e;
  box-shadow: 0 -4px #ffd75e, 0 4px #c8922a, -4px 0 #f0b93c, 4px 0 #f0b93c;
  animation: sb-hint-in 0.5s ease-out;
}
@keyframes sb-hint-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .sb-hint { animation: none; } }
.sb-hint h3 { margin: 0 0 6px; font: 700 15px/1.3 monospace; color: #ffd75e; }
.sb-hint p { margin: 0 0 12px; }
.sb-hint button {
  display: block; margin-left: auto; padding: 6px 12px; border: 0;
  font: 13px monospace; color: #17131f; background: #f0b93c; cursor: pointer;
  box-shadow: inset 0 -3px #b47f1f, inset 0 3px #ffe28a;
}
.sb-hint button:hover { background: #ffd75e; }
.sb-hint button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
`;

/** Height of the level, spirit and marks lines the notes sit below. */
const BELOW_HUD = 90;

/** The stack of tutorial hints in the top-right corner of the game view. */
export class HintNotes {
  private readonly box = document.createElement('div');

  constructor(private readonly canvas: HTMLCanvasElement) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    this.box.className = 'sb-hints';
    this.box.setAttribute('aria-live', 'polite');
    document.body.appendChild(this.box);
    window.addEventListener('resize', () => this.place());
  }

  show = realizes(
    SwTraceables.SW_097_A_TUTORIAL_HINT_STAYS_UNTIL_THE_PLAYER_CLOSES_IT,
    (hint: TutorialHint, onClose: () => void) => {
      const note = document.createElement('section');
      note.className = 'sb-hint';
      const title = document.createElement('h3');
      title.textContent = hint.title;
      const text = document.createElement('p');
      text.textContent = hint.text;
      const button = document.createElement('button');
      button.textContent = hint.button;
      button.addEventListener('click', () => {
        note.remove();
        onClose();
      });
      note.append(title, text, button);
      this.place();
      this.box.append(note);
    },
  );

  /** In the canvas's corner, or the window's where the canvas reaches past it. */
  private place() {
    const view = this.canvas.getBoundingClientRect();
    const top = Math.max(0, view.top + BELOW_HUD);
    const right = document.documentElement.clientWidth - view.right;
    this.box.style.top = `${top}px`;
    this.box.style.right = `${Math.max(0, right) + 10}px`;
    this.box.style.maxHeight = `calc(100vh - ${top}px)`;
  }
}
