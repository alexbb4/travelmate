import * as LocalAuthentication from 'expo-local-authentication';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { GlassSurface } from '@/components/GlassSurface';
import { LiquidBackdrop } from '@/components/LiquidBackdrop';
import { getAppSettings } from '@/db/repository';
import { useAppTheme } from '@/theme/ThemeProvider';

function FingerprintIcon({ color, size = 34 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 11c0 3.5-1.5 7-3.5 9M15 9.5a3 3 0 0 0-6 0c0 2-.5 4.5-2 7M18 11c0 3.5-1 6.5-2.5 9M6.5 7.5A6.5 6.5 0 0 1 18.5 11M4.5 11a8 8 0 0 1 .7-3.3M12 6.5a5 5 0 0 1 4 2"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * Wraps the app root and shows a frosted biometric/PIN unlock overlay
 * when `appLockEnabled` is turned on in Settings.
 */
export function AppLockGate({ children }: { children: React.ReactNode }) {
  const { palette, ready } = useAppTheme();
  const [locked, setLocked] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const appStateRef = useRef(AppState.currentState);

  const checkLockSetting = useCallback(async () => {
    if (Platform.OS === 'web') return;
    try {
      const settings = await getAppSettings();
      const on = Boolean(settings.appLockEnabled);
      setEnabled(on);
      if (on) setLocked(true);
    } catch {
      // Fail open if settings table is not yet ready.
    }
  }, []);

  useEffect(() => {
    if (ready) {
      void checkLockSetting();
    }
  }, [ready, checkLockSetting]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (next) => {
      const prev = appStateRef.current;
      appStateRef.current = next;
      if (prev?.match(/inactive|background/) && next === 'active' && enabled) {
        setLocked(true);
        setErrorMsg(null);
      }
    });
    return () => sub.remove();
  }, [enabled]);

  const handleUnlock = async (disableDeviceFallback = false) => {
    setErrorMsg(null);
    try {
      const hasHw = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHw || !enrolled) {
        setLocked(false);
        return;
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock Travelmate',
        fallbackLabel: 'Use Device PIN',
        disableDeviceFallback,
      });
      if (res.success) {
        setLocked(false);
      } else if (res.error !== 'user_cancel') {
        setErrorMsg('Authentication failed. Try again.');
      }
    } catch {
      setErrorMsg('Unable to verify identity on this device.');
    }
  };

  useEffect(() => {
    if (locked && Platform.OS !== 'web') {
      void handleUnlock(false);
    }
  }, [locked]);

  return (
    <View style={{ flex: 1 }}>
      {children}
      {locked ? (
        <View style={[StyleSheet.absoluteFill, styles.overlay, { backgroundColor: palette.bg }]}>
          <LiquidBackdrop />
          <GlassSurface variant="modal" borderRadius={26} style={styles.card}>
            <View style={[styles.badge, { backgroundColor: palette.accent }]}>
              <Text style={styles.badgeEmoji}>🧳</Text>
            </View>
            <Text style={[styles.title, { color: palette.ink }]}>Travelmate Locked</Text>
            <Text style={[styles.sub, { color: palette.sub }]}>
              Unlock to view your memories &amp; trip vault
            </Text>

            <Pressable
              onPress={() => void handleUnlock(true)}
              style={[styles.bioCircle, { backgroundColor: palette.accentSoft, borderColor: palette.accent }]}
            >
              <FingerprintIcon color={palette.accent} size={36} />
            </Pressable>

            {errorMsg ? (
              <Text style={[styles.err, { color: palette.danger }]}>{errorMsg}</Text>
            ) : null}

            <Pressable
              onPress={() => void handleUnlock(false)}
              style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
            >
              <Text style={[styles.primaryText, { color: palette.accentInk }]}>
                Unlock with Biometrics
              </Text>
            </Pressable>

            <Pressable onPress={() => void handleUnlock(false)} hitSlop={8}>
              <Text style={[styles.link, { color: palette.sub }]}>Use Device PIN</Text>
            </Pressable>
          </GlassSurface>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    zIndex: 999,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    padding: 26,
    alignItems: 'center',
    gap: 12,
  },
  badge: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  badgeEmoji: { fontSize: 28 },
  title: { fontSize: 21, fontWeight: '800' },
  sub: { fontSize: 13.5, textAlign: 'center', lineHeight: 19 },
  bioCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
  },
  err: { fontSize: 12.5, fontWeight: '600', textAlign: 'center' },
  primaryBtn: {
    width: '100%',
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryText: { fontSize: 14.5, fontWeight: '800' },
  link: { fontSize: 13, fontWeight: '700', marginTop: 2 },
});
