// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { realizes, SwTraceables } from '../../src/clew/traceables/clew';
import { PALETTE } from './palette';

type Background = {
  file: string;
  /** Which part of the drawing a narrow screen keeps, from left to right. */
  focus: string;
  /** Drawn on light paper, so the text has to be dark. */
  light?: boolean;
};

export const BACKGROUNDS: readonly Background[] = [
  { file: 'shrine', focus: '66%' },
  { file: 'tree', focus: '97%' },
  { file: 'cards', focus: '78%' },
  { file: 'cliff', focus: '44%' },
  { file: 'spirit', focus: '56%', light: true },
];

/** `random` is a `Math.random()` value: 0 up to, not including, 1. */
export const pickBackground = realizes(
  SwTraceables.SW_100_A_LANDING_PAGE_STANDS_BEFORE_THE_GAME,
  (random: number): Background =>
    BACKGROUNDS[Math.floor(random * BACKGROUNDS.length)],
);

const CSS = `
.sb-landing {
  position: fixed; inset: 0; overflow: auto; background: ${PALETTE.night};
  color: ${PALETTE.paper}; font: 20px/1.5 Georgia, serif;
}
.sb-landing img {
  position: fixed; inset: 0; width: 100%; height: 100%; object-fit: cover;
}
.sb-landing div {
  position: relative; box-sizing: border-box;
  padding: max(28px, 7vmin) max(24px, 5vw);
}
.sb-landing h1 {
  margin: 0; color: ${PALETTE.brightLight}; font-weight: 400; line-height: 1.1;
  font-size: clamp(44px, 5vw, 96px);
}
.sb-landing p { margin: 16px 0 24px; }
.sb-landing button {
  min-height: 48px; padding: 8px 28px; border: 0; cursor: pointer;
  font: inherit; color: ${PALETTE.night}; background: ${PALETTE.spiritLight};
}
.sb-landing button:hover { background: ${PALETTE.brightLight}; }
.sb-landing button:focus-visible { outline: 3px solid #fff; outline-offset: 3px; }
.sb-landing a { display: block; width: max-content; margin-top: 20px; color: inherit; }
.sb-landing.light { background: #f6efdf; color: ${PALETTE.ink}; }
.sb-landing.light h1 { color: inherit; }
.sb-landing.light button:focus-visible { outline-color: ${PALETTE.ink}; }
/* Too narrow for the text to sit beside the subject: it goes above instead. */
@media (max-aspect-ratio: 1) {
  .sb-landing img {
    top: 250px; height: calc(100% - 250px);
    mask-image: linear-gradient(transparent, #000 90px);
  }
}
`;

/** Covers the window until the player presses the button. */
export function showLanding(onPlay: () => void): void {
  const { file, focus, light } = pickBackground(Math.random());
  const page = document.createElement('main');
  page.className = light ? 'sb-landing light' : 'sb-landing';
  page.innerHTML = `<style>${CSS}</style>
<img src="${import.meta.env.BASE_URL}landing/${file}.webp" alt="" style="object-position: ${focus}" />
<div>
  <h1>Spiritbound</h1>
  <p>Cards are your soul.<br />Gear is your body.</p>
  <button type="button">Begin again</button>
  <a href="https://timon-borter.ch/spiritbound/">Read the guide</a>
</div>`;
  page.querySelector('button')!.addEventListener('click', () => {
    page.remove();
    onPlay();
  });
  document.body.append(page);
}
