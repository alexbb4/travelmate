import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

import {
  getAppSettings,
  updateAppSettings,
  updatePerson,
} from '@/db/repository';
import type { ScrapbookViewMode } from '@/domain/scrapbookTimeline';
import {
  DARK_PALETTE,
  LIGHT_PALETTE,
  type ThemeMode,
  type ThemePalette,
} from '@/theme/tokens';

interface CompleteOnboardingInput {
  name?: string;
  phone?: string;
  email?: string;
  defaultCurrency?: string;
  themeMode?: ThemeMode;
}

interface ThemeContextValue {
  ready: boolean;
  themeMode: ThemeMode;
  palette: ThemePalette;
  defaultCurrency: string;
  ownerPersonId: string;
  scrapbookViewMode: ScrapbookViewMode;
  onboardingCompleted: boolean;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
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
  const [defaultCurrency, setDefaultCurrencyState] = useState('INR');
  const [ownerPersonId, setOwnerPersonId] = useState('self');
  const [scrapbookViewMode, setScrapbookViewModeState] =
    useState<ScrapbookViewMode>('masonry');
  const [onboardingCompleted, setOnboardingCompleted] = useState(false);

  const reloadSettings = useCallback(async () => {
    try {
      const settings = await getAppSettings();
      setThemeModeState(settings.themeMode);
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
      const nextCurrency = input?.defaultCurrency?.trim().toUpperCase() || defaultCurrency;

      setThemeModeState(nextTheme);
      setDefaultCurrencyState(nextCurrency);
      setOnboardingCompleted(true);

      await updateAppSettings({
        themeMode: nextTheme,
        defaultCurrency: nextCurrency,
        onboardingCompleted: true,
      });
    },
    [ownerPersonId, themeMode, defaultCurrency]
  );

  const palette = useMemo<ThemePalette>(() => {
    const resolved =
      themeMode === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : themeMode;
    return resolved === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
  }, [themeMode, systemScheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      ready,
      themeMode,
      palette,
      defaultCurrency,
      ownerPersonId,
      scrapbookViewMode,
      onboardingCompleted,
      setThemeMode,
      setDefaultCurrency,
      setScrapbookViewMode,
      completeOnboarding,
      reloadSettings,
    }),
    [
      ready,
      themeMode,
      palette,
      defaultCurrency,
      ownerPersonId,
      scrapbookViewMode,
      onboardingCompleted,
      setThemeMode,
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
