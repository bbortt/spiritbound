// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

import { expect, it } from 'vitest';
import keycloakCss from '../../deploy/keycloak/themes/spiritbound/login/resources/css/spiritbound.css?raw';
import { SwTraceables, verifies } from '../../src/clew/traceables/clew';
import { PALETTE } from './palette';

type Colour = keyof typeof PALETTE;

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

verifies(
  SwTraceables.SW_101_THE_SIGN_IN_SCREENS_SHARE_THE_LANDING_PAGES_COLOURS,
  () => {
    it('the Keycloak theme declares the same colours as the client', () => {
      const declared = [
        ...keycloakCss.matchAll(/^ {2}--([a-z-]+): (#\w{6});/gm),
      ];
      expect(declared.length).toBeGreaterThan(0);
      for (const [, name, value] of declared) {
        const key = name.replace(/-(\w)/g, (_, c) => c.toUpperCase());
        expect(value, name).toBe(PALETTE[key as Colour]);
      }
    });

    it.each<[Colour, Colour]>([
      ['paper', 'night'],
      ['paper', 'dusk'],
      ['ember', 'night'],
      ['brightLight', 'night'],
      ['night', 'spiritLight'],
      ['night', 'brightLight'],
    ])('%s text is readable on %s', (text, ground) => {
      const [dark, light] = [PALETTE[text], PALETTE[ground]]
        .map(luminance)
        .sort((a, b) => a - b);
      expect((light + 0.05) / (dark + 0.05)).toBeGreaterThan(4.5);
    });
  },
);
