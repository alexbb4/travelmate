import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppTheme } from '@/theme/ThemeProvider';
import { useResponsive } from '@/theme/responsive';
import { RADII, type ThemeMode } from '@/theme/tokens';

const QUICK_CURRENCIES = [
  { code: 'INR', label: 'INR ₹' },
  { code: 'USD', label: 'USD $' },
  { code: 'EUR', label: 'EUR €' },
  { code: 'THB', label: 'THB ฿' },
  { code: 'GBP', label: 'GBP £' },
];

export default function OnboardingScreen() {
  const { palette, defaultCurrency, themeMode, setThemeMode, completeOnboarding } =
    useAppTheme();
  const { formMaxWidth, horizontalPadding } = useResponsive();
  const router = useRouter();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [currency, setCurrency] = useState(defaultCurrency);
  const [saving, setSaving] = useState(false);

  const previewName = name.trim() || 'You';
  const boundStyle = {
    width: '100%' as const,
    maxWidth: formMaxWidth,
    alignSelf: 'center' as const,
  };

  const handleContinue = async (skip: boolean) => {
    if (saving) return;
    setSaving(true);
    try {
      await completeOnboarding(
        skip
          ? { name: 'You' }
          : {
              name,
              phone,
              email,
              defaultCurrency: currency,
              themeMode,
            }
      );
      router.replace('/(tabs)');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={[
            styles.topBar,
            boundStyle,
            { paddingHorizontal: horizontalPadding },
          ]}
        >
          <View style={[styles.badge, { backgroundColor: palette.accentSoft }]}>
            <Text style={[styles.badgeText, { color: palette.accent }]}>Welcome</Text>
          </View>
          <Pressable
            disabled={saving}
            onPress={() => handleContinue(true)}
            style={[styles.skipBtn, { backgroundColor: palette.tile }]}
          >
            <Text style={[styles.skipText, { color: palette.sub }]}>Skip →</Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            boundStyle,
            { paddingHorizontal: horizontalPadding },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.hero}>
            <Text style={[styles.title, { color: palette.ink }]}>Travelmate 🧳📷</Text>
            <Text style={[styles.subtitle, { color: palette.sub }]}>
              Set a few optional basics. Nothing is mandatory — leave blank to appear as{' '}
              <Text style={{ fontWeight: '800', color: palette.ink }}>"You"</Text>.
            </Text>
          </View>

          {/* Optional Profile */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.sectionLabel, { color: palette.muted }]}>
              YOUR INFO (OPTIONAL)
            </Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder='Your name (defaults to "You")'
              placeholderTextColor={palette.muted}
              style={[
                styles.input,
                {
                  backgroundColor: palette.tile,
                  color: palette.ink,
                  borderColor: palette.border,
                },
              ]}
            />
            <View style={styles.rowTwo}>
              <TextInput
                value={phone}
                onChangeText={setPhone}
                placeholder="Phone (optional)"
                keyboardType="phone-pad"
                placeholderTextColor={palette.muted}
                style={[
                  styles.input,
                  styles.half,
                  {
                    backgroundColor: palette.tile,
                    color: palette.ink,
                    borderColor: palette.border,
                  },
                ]}
              />
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="Email (optional)"
                keyboardType="email-address"
                autoCapitalize="none"
                placeholderTextColor={palette.muted}
                style={[
                  styles.input,
                  styles.half,
                  {
                    backgroundColor: palette.tile,
                    color: palette.ink,
                    borderColor: palette.border,
                  },
                ]}
              />
            </View>
            <Text style={[styles.previewHint, { color: palette.accent }]}>
              Preview in splits: <Text style={{ fontWeight: '900' }}>{previewName}</Text>
            </Text>
          </View>

          {/* Default Currency */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.sectionLabel, { color: palette.muted }]}>
              DEFAULT CURRENCY
            </Text>
            <View style={styles.chipWrap}>
              {QUICK_CURRENCIES.map((c) => {
                const active = currency === c.code;
                return (
                  <Pressable
                    key={c.code}
                    onPress={() => setCurrency(c.code)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? palette.accent : palette.tile,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? palette.accentInk : palette.sub },
                      ]}
                    >
                      {c.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Theme Preference */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.sectionLabel, { color: palette.muted }]}>
              APPEARANCE
            </Text>
            <View style={styles.themeRow}>
              {(
                [
                  { id: 'light', label: '☀️ White' },
                  { id: 'dark', label: '🌙 Dark' },
                  { id: 'system', label: '📱 System' },
                ] as { id: ThemeMode; label: string }[]
              ).map((t) => {
                const active = themeMode === t.id;
                return (
                  <Pressable
                    key={t.id}
                    onPress={() => setThemeMode(t.id)}
                    style={[
                      styles.themeBtn,
                      {
                        backgroundColor: active ? palette.accentSoft : palette.tile,
                        borderColor: active ? palette.accent : 'transparent',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.themeBtnText,
                        { color: active ? palette.accent : palette.sub },
                      ]}
                    >
                      {t.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Pressable
            disabled={saving}
            onPress={() => handleContinue(false)}
            style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={[styles.primaryBtnText, { color: palette.accentInk }]}>
              Continue as "{previewName}" →
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  badge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: RADII.pill },
  badgeText: { fontSize: 12, fontWeight: '800' },
  skipBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: RADII.pill },
  skipText: { fontSize: 12, fontWeight: '800' },
  scroll: { flexGrow: 1, paddingBottom: 24, gap: 14 },
  hero: { paddingTop: 6, gap: 6 },
  title: { fontSize: 26, fontWeight: '900', letterSpacing: -0.4 },
  subtitle: { fontSize: 13, lineHeight: 19 },
  card: { borderRadius: RADII.card, borderWidth: 1, padding: 16, gap: 10 },
  sectionLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  input: {
    borderRadius: RADII.tile,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 13,
    fontWeight: '600',
  },
  rowTwo: { flexDirection: 'row', gap: 8 },
  half: { flex: 1, minWidth: 0 },
  previewHint: { fontSize: 12, fontWeight: '700' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: RADII.pill },
  chipText: { fontSize: 12, fontWeight: '800' },
  themeRow: { flexDirection: 'row', gap: 8 },
  themeBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: RADII.tile,
    borderWidth: 1.5,
    alignItems: 'center',
  },
  themeBtnText: { fontSize: 12, fontWeight: '800' },
  primaryBtn: {
    marginTop: 4,
    paddingVertical: 15,
    borderRadius: 18,
    alignItems: 'center',
  },
  primaryBtnText: { fontSize: 14, fontWeight: '900' },
});
