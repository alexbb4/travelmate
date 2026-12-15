import { CLASSIC_SOLID_THEME } from './themes/classicSolid';
import { LIQUID_GLASS_THEME } from './themes/liquidGlass';
import { SPATIAL_GLASS_THEME } from './themes/spatialGlass';
import type { ThemeSpec, UiThemeId } from './tokens';

export const DEFAULT_UI_THEME_ID: UiThemeId = 'liquid-glass';

/**
 * Add any new theme preset here to make it automatically available
 * in Settings and across all Theme-aware components.
 */
export const THEME_REGISTRY: Record<string, ThemeSpec> = {
  [LIQUID_GLASS_THEME.id]: LIQUID_GLASS_THEME,
  [SPATIAL_GLASS_THEME.id]: SPATIAL_GLASS_THEME,
  [CLASSIC_SOLID_THEME.id]: CLASSIC_SOLID_THEME,
};

export function getThemeSpec(id?: string | null): ThemeSpec {
  if (id && THEME_REGISTRY[id]) {
    return THEME_REGISTRY[id];
  }
  return THEME_REGISTRY[DEFAULT_UI_THEME_ID];
}

export function listThemes(): ThemeSpec[] {
  return Object.values(THEME_REGISTRY);
}
