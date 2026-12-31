// Scene colours follow the brand tokens in src/styles/tokens.css (plus white and near-white tints).
import type { EnvTheme } from './environment';

export const PALETTE = { forest: '#061f1d', pine: '#0b2e2a', spruce: '#133e39', moss: '#0a7a4e', sage: '#45cf98', mint: '#d6f7ea' } as const;

export type SceneTheme = {
  exposure: number;
  env: number;
  hemi: [string, string, number];
  key: [string, number];
  rim: [string, number];
  shell: string;
  paint: string;
  shadow: number;
  glow: string;
  env3d: EnvTheme;
};

export const SCENE_THEMES: Record<'light' | 'dark', SceneTheme> = {
  light: {
    exposure: 1.0,
    env: 1.0,
    hemi: ['#ffffff', PALETTE.sage, 0.9],
    key: ['#ffffff', 2.6],
    rim: [PALETTE.mint, 1.2],
    shell: '#f4faf6',
    paint: '#e9f4ed',
    shadow: 0.5,
    glow: PALETTE.moss,
    env3d: {
      floor: '#e9f3ec',
      floorAlpha: 0.86,
      line: '#ffffff',
      bay: PALETTE.sage,
      hedge: PALETTE.moss,
      canopy: '#f4faf6',
      canopyGlow: '#ffffff',
      hills: ['#8fcfb8', '#8fcfb8'],
      hillAlpha: 0.22,
      block: '#dfe6e0',
      map: 'light',
      blockTop: '#ffffff',
      route: PALETTE.moss,
      pinCar: PALETTE.moss,
      pinBike: PALETTE.pine,
    },
  },
  dark: {
    exposure: 1.1,
    env: 0.38,
    hemi: [PALETTE.sage, PALETTE.forest, 0.45],
    key: [PALETTE.mint, 1.4],
    rim: [PALETTE.sage, 2.6],
    shell: '#dfece4',
    paint: '#e3efe7',
    shadow: 0.75,
    glow: PALETTE.sage,
    env3d: {
      floor: '#0b2421',
      floorAlpha: 0.78,
      line: PALETTE.sage,
      bay: PALETTE.moss,
      hedge: PALETTE.spruce,
      canopy: '#122d29',
      canopyGlow: PALETTE.mint,
      hills: [PALETTE.spruce, PALETTE.pine],
      hillAlpha: 0.9,
      block: '#1d443b',
      map: 'dark',
      blockTop: PALETTE.spruce,
      route: PALETTE.mint,
      pinCar: PALETTE.mint,
      pinBike: PALETTE.sage,
    },
  },
};
