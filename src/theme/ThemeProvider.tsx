import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

import {
  getAppSettings,
  updateAppSettings,
  updatePerson,
} from '@/db/repository';
import type { ScrapbookViewMode } from '@/domain/scrapbookTimeline';
import {
  DEFAULT_UI_THEME_ID,
  getThemeSpec,
  listThemes,
} from '@/theme/registry';
import type {
  ThemeMode,
  ThemePalette,
  ThemeSpec,
  UiThemeId,
} from '@/theme/tokens';

interface CompleteOnboardingInput {
  name?: string;
  phone?: string;
  email?: string;
  defaultCurrency?: string;
  themeMode?: ThemeMode;
  uiTheme?: UiThemeId;
}

interface ThemeContextValue {
  ready: boolean;
  themeMode: ThemeMode;
  uiTheme: UiThemeId;
  themeSpec: ThemeSpec;
  availableThemes: ThemeSpec[];
  palette: ThemePalette;
  defaultCurrency: string;
  ownerPersonId: string;
  scrapbookViewMode: ScrapbookViewMode;
  onboardingCompleted: boolean;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  setUiTheme: (id: UiThemeId) => Promise<void>;
  setDefaultCurrency: (code: string) => Promise<void>;
  setScrapbookViewMode: (mode: ScrapbookViewMode) => Promise<void>;
  completeOnboarding: (input?: CompleteOnboardingInput) => Promise<void>;
  reloadSettings: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [ready, setReady] = useState(false);
  const [themeMode, setThemeModeState] = useState<ThemeMode>('system');
  const [uiTheme, setUiThemeState] = useState<UiThemeId>(DEFAULT_UI_THEME_ID);
  const [defaultCurrency, setDefaultCurrencyState] = useState('INR');
  const [ownerPersonId, setOwnerPersonId] = useState('self');
  const [scrapbookViewMode, setScrapbookViewModeState] =
    useState<ScrapbookViewMode>('masonry');
  const [onboardingCompleted, setOnboardingCompleted] = useState(false);

  const reloadSettings = useCallback(async () => {
    try {
      const settings = await getAppSettings();
      setThemeModeState(settings.themeMode);
      setUiThemeState(settings.uiTheme ?? DEFAULT_UI_THEME_ID);
      setDefaultCurrencyState(settings.defaultCurrency);
      setOwnerPersonId(settings.ownerPersonId);
      setScrapbookViewModeState(settings.scrapbookViewMode);
      setOnboardingCompleted(settings.onboardingCompleted);
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    reloadSettings();
  }, [reloadSettings]);

  const setThemeMode = useCallback(async (mode: ThemeMode) => {
    setThemeModeState(mode);
    await updateAppSettings({ themeMode: mode });
  }, []);

  const setUiTheme = useCallback(async (id: UiThemeId) => {
    setUiThemeState(id);
    await updateAppSettings({ uiTheme: id });
  }, []);

  const setDefaultCurrency = useCallback(async (code: string) => {
    const upper = code.trim().toUpperCase();
    setDefaultCurrencyState(upper);
    await updateAppSettings({ defaultCurrency: upper });
  }, []);

  const setScrapbookViewMode = useCallback(async (mode: ScrapbookViewMode) => {
    setScrapbookViewModeState(mode);
    await updateAppSettings({ scrapbookViewMode: mode });
  }, []);

  const completeOnboarding = useCallback(
    async (input?: CompleteOnboardingInput) => {
      const finalName = input?.name?.trim() || 'You';
      await updatePerson(ownerPersonId, {
        name: finalName,
        phone: input?.phone?.trim() || null,
        email: input?.email?.trim() || null,
      });

      const nextTheme = input?.themeMode ?? themeMode;
      const nextUiTheme = input?.uiTheme ?? uiTheme;
      const nextCurrency = input?.defaultCurrency?.trim().toUpperCase() || defaultCurrency;

      setThemeModeState(nextTheme);
      setUiThemeState(nextUiTheme);
      setDefaultCurrencyState(nextCurrency);
      setOnboardingCompleted(true);

      await updateAppSettings({
        themeMode: nextTheme,
        uiTheme: nextUiTheme,
        defaultCurrency: nextCurrency,
        onboardingCompleted: true,
      });
    },
    [ownerPersonId, themeMode, uiTheme, defaultCurrency]
  );

  const themeSpec = useMemo(() => getThemeSpec(uiTheme), [uiTheme]);
  const availableThemes = useMemo(() => listThemes(), []);

  const palette = useMemo<ThemePalette>(() => {
    const resolved =
      themeMode === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : themeMode;
    return resolved === 'dark' ? themeSpec.palettes.dark : themeSpec.palettes.light;
  }, [themeMode, systemScheme, themeSpec]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      ready,
      themeMode,
      uiTheme,
      themeSpec,
      availableThemes,
      palette,
      defaultCurrency,
      ownerPersonId,
      scrapbookViewMode,
      onboardingCompleted,
      setThemeMode,
      setUiTheme,
      setDefaultCurrency,
      setScrapbookViewMode,
      completeOnboarding,
      reloadSettings,
    }),
    [
      ready,
      themeMode,
      uiTheme,
      themeSpec,
      availableThemes,
      palette,
      defaultCurrency,
      ownerPersonId,
      scrapbookViewMode,
      onboardingCompleted,
      setThemeMode,
      setUiTheme,
      setDefaultCurrency,
      setScrapbookViewMode,
      completeOnboarding,
      reloadSettings,
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useAppTheme must be used within AppThemeProvider');
  }
  return ctx;
}
