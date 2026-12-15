export type ThemeMode = 'light' | 'dark' | 'system';

export type UiThemeId = 'liquid-glass' | 'spatial-glass' | 'classic-solid' | (string & {});

export interface ThemePalette {
  mode: 'light' | 'dark';
  bg: string;
  card: string;
  tile: string;
  border: string;
  glass: string;
  glassBorder: string;
  glassHighlight: string;
  glassStrong: string;
  shutterBg: string;
  shutterRing: string;
  shutterInk: string;
  ink: string;
  sub: string;
  muted: string;
  accent: string;
  accentInk: string;
  accentSoft: string;
  warm: string;
  warmSoft: string;
  danger: string;
  dangerSoft: string;
  dock: string;
  dockInk: string;
  statusBarStyle: 'dark' | 'light';
}

export interface ThemeSurfaceSpec {
  useBlur: boolean;
  blurIntensity: number;
  liquidGlass?: boolean;
  radii: {
    card: number;
    control: number;
    dock: number;
  };
}

export interface ThemeChromeSpec {
  dockMode: 'floating-overlay' | 'inline';
  headerMode: 'floating-blur' | 'solid';
  shutterFab: boolean;
}

export interface ThemeSpec {
  id: UiThemeId;
  label: string;
  description: string;
  swatches: [string, string, string];
  surface: ThemeSurfaceSpec;
  chrome: ThemeChromeSpec;
  palettes: {
    light: ThemePalette;
    dark: ThemePalette;
  };
}

export const LIGHT_PALETTE: ThemePalette = {
  mode: 'light',
  bg: '#F7F8FA',
  card: '#FFFFFF',
  tile: '#EEF1F5',
  border: 'rgba(15, 23, 42, 0.09)',
  glass: 'rgba(255, 255, 255, 0.62)',
  glassBorder: 'rgba(15, 23, 42, 0.12)',
  glassHighlight: 'rgba(255, 255, 255, 0.85)',
  glassStrong: 'rgba(15, 23, 42, 0.06)',
  shutterBg: '#111827',
  shutterRing: 'rgba(5, 150, 105, 0.55)',
  shutterInk: '#FFFFFF',
  ink: '#0F172A',
  sub: '#475569',
  muted: '#64748B',
  accent: '#059669',
  accentInk: '#FFFFFF',
  accentSoft: 'rgba(5, 150, 105, 0.14)',
  warm: '#D97706',
  warmSoft: 'rgba(217, 119, 6, 0.14)',
  danger: '#DC2626',
  dangerSoft: 'rgba(220, 38, 38, 0.14)',
  dock: 'rgba(255, 255, 255, 0.66)',
  dockInk: '#0F172A',
  statusBarStyle: 'dark',
};

export const DARK_PALETTE: ThemePalette = {
  mode: 'dark',
  bg: '#0A0D12',
  card: '#12161E',
  tile: '#191E28',
  border: 'rgba(255, 255, 255, 0.10)',
  glass: 'rgba(16, 20, 28, 0.54)',
  glassBorder: 'rgba(255, 255, 255, 0.16)',
  glassHighlight: 'rgba(255, 255, 255, 0.24)',
  glassStrong: 'rgba(255, 255, 255, 0.10)',
  shutterBg: '#FAFAFA',
  shutterRing: 'rgba(16, 185, 129, 0.60)',
  shutterInk: '#0A0D12',
  ink: '#F8FAFC',
  sub: '#94A3B8',
  muted: '#64748B',
  accent: '#10B981',
  accentInk: '#052E16',
  accentSoft: 'rgba(16, 185, 129, 0.18)',
  warm: '#FBBF24',
  warmSoft: 'rgba(251, 191, 36, 0.18)',
  danger: '#F87171',
  dangerSoft: 'rgba(248, 113, 113, 0.18)',
  dock: 'rgba(16, 20, 28, 0.62)',
  dockInk: '#F8FAFC',
  statusBarStyle: 'light',
};

export const AVATAR_COLORS = [
  '#059669',
  '#D97706',
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#0D9488',
  '#EA580C',
];

export const RADII = {
  card: 18,
  tile: 14,
  pill: 999,
  button: 14,
};
