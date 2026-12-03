export type ThemeMode = 'light' | 'dark' | 'system';

export interface ThemePalette {
  mode: 'light' | 'dark';
  bg: string;
  card: string;
  tile: string;
  border: string;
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

export const LIGHT_PALETTE: ThemePalette = {
  mode: 'light',
  bg: '#F6F5F1',
  card: '#FFFFFF',
  tile: '#EFECE6',
  border: '#E4E1DA',
  ink: '#141413',
  sub: '#57534E',
  muted: '#78716C',
  accent: '#059669',
  accentInk: '#FFFFFF',
  accentSoft: '#DCFCE7',
  warm: '#D97706',
  warmSoft: '#FEF3C7',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  dock: '#18181B',
  dockInk: '#FAFAFA',
  statusBarStyle: 'dark',
};

export const DARK_PALETTE: ThemePalette = {
  mode: 'dark',
  bg: '#0A0A0C',
  card: '#141418',
  tile: '#1E1E24',
  border: '#27272F',
  ink: '#FAFAFA',
  sub: '#A1A1AA',
  muted: '#71717A',
  accent: '#10B981',
  accentInk: '#052E16',
  accentSoft: 'rgba(16, 185, 129, 0.16)',
  warm: '#FBBF24',
  warmSoft: 'rgba(251, 191, 36, 0.16)',
  danger: '#F87171',
  dangerSoft: 'rgba(248, 113, 113, 0.16)',
  dock: '#27272F',
  dockInk: '#FAFAFA',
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
  card: 24,
  tile: 16,
  pill: 999,
  button: 16,
};
