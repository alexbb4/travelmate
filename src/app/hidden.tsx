import * as LocalAuthentication from 'expo-local-authentication';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton } from '@/components/BackButton';
import { GlassSurface } from '@/components/GlassSurface';
import { LiquidBackdrop } from '@/components/LiquidBackdrop';
import {
  listHiddenScrapbookEntries,
  setScrapbookHidden,
  type ScrapbookEntry,
} from '@/db/repository';
import { parseScrapbookMediaList } from '@/domain/scrapbookMedia';
import { useAppTheme } from '@/theme/ThemeProvider';

export default function HiddenMemoriesScreen() {
  const { palette } = useAppTheme();
  const router = useRouter();
  const [unlocked, setUnlocked] = useState(Platform.OS === 'web');
  const [entries, setEntries] = useState<ScrapbookEntry[]>([]);

  const loadHidden = useCallback(async () => {
    const rows = await listHiddenScrapbookEntries();
    setEntries(rows);
  }, []);

  const promptUnlock = useCallback(async () => {
    if (Platform.OS === 'web') {
      setUnlocked(true);
      await loadHidden();
      return;
    }
    try {
      const hasHw = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHw || !enrolled) {
        setUnlocked(true);
        await loadHidden();
        return;
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock Hidden Memories',
        fallbackLabel: 'Use Device PIN',
        disableDeviceFallback: false,
      });
      if (res.success) {
        setUnlocked(true);
        await loadHidden();
      }
    } catch {
      setUnlocked(false);
    }
  }, [loadHidden]);

  useFocusEffect(
    useCallback(() => {
      if (unlocked) {
        void loadHidden();
      } else {
        void promptUnlock();
      }
    }, [unlocked, loadHidden, promptUnlock])
  );

  const handleUnhide = async (entry: ScrapbookEntry) => {
    await setScrapbookHidden(entry.id, false);
    await loadHidden();
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]} edges={['top']}>
      <LiquidBackdrop />
      <View style={styles.header}>
        <BackButton fallbackHref="/(tabs)/settings" onPress={() => router.back()} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={[styles.headerTitle, { color: palette.ink }]}>Hidden Memories</Text>
          {unlocked ? (
            <View style={[styles.badge, { backgroundColor: palette.accentSoft }]}>
              <Text style={[styles.badgeText, { color: palette.accent }]}>Unlocked</Text>
            </View>
          ) : null}
        </View>
        <View style={{ width: 38 }} />
      </View>

      {!unlocked ? (
        <View style={styles.lockedWrap}>
          <GlassSurface variant="modal" borderRadius={24} style={styles.lockedCard}>
            <Text style={{ fontSize: 34 }}>🔐</Text>
            <Text style={[styles.lockedTitle, { color: palette.ink }]}>Vault Locked</Text>
            <Text style={[styles.lockedSub, { color: palette.sub }]}>
              Verify with biometrics or device PIN to view hidden memories.
            </Text>
            <Pressable
              onPress={() => void promptUnlock()}
              style={[styles.unlockBtn, { backgroundColor: palette.accent }]}
            >
              <Text style={[styles.unlockBtnText, { color: palette.accentInk }]}>Unlock</Text>
            </Pressable>
          </GlassSurface>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <GlassSurface variant="card" borderRadius={14} style={styles.infoPill}>
            <Text style={[styles.infoText, { color: palette.sub }]}>
              🔒 Hidden from Memories grid, Timeline, Roll &amp; Map
            </Text>
          </GlassSurface>

          {entries.length === 0 ? (
            <GlassSurface variant="card" borderRadius={20} style={styles.emptyCard}>
              <Text style={{ fontSize: 28 }}>🙈</Text>
              <Text style={[styles.emptyTitle, { color: palette.ink }]}>No hidden memories</Text>
              <Text style={[styles.emptySub, { color: palette.sub }]}>
                Tap ••• on any memory and choose &quot;Move to Hidden&quot; to store it privately here.
              </Text>
            </GlassSurface>
          ) : (
            <View style={styles.grid}>
              {entries.map((entry) => {
                const firstUri = parseScrapbookMediaList(entry)[0]?.uri || entry.imageUri;
                return (
                  <Pressable
                    key={entry.id}
                    onPress={() =>
                      router.push({ pathname: '/scrapbook/view/[id]', params: { id: entry.id } })
                    }
                    style={[
                      styles.card,
                      { backgroundColor: palette.card, borderColor: palette.border },
                    ]}
                  >
                    <View>
                      <Image source={{ uri: firstUri }} style={styles.photo} resizeMode="cover" />
                      <View style={styles.lockDot}>
                        <Text style={{ fontSize: 10 }}>🔒</Text>
                      </View>
                    </View>
                    <Text style={[styles.cardTitle, { color: palette.ink }]} numberOfLines={1}>
                      {entry.title}
                    </Text>
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        void handleUnhide(entry);
                      }}
                      style={[styles.unhideBtn, { backgroundColor: palette.accentSoft }]}
                    >
                      <Text style={[styles.unhideText, { color: palette.accent }]}>Unhide</Text>
                    </Pressable>
                  </Pressable>
                );
              })}
            </View>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  headerTitle: { fontSize: 18, fontWeight: '800' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 10.5, fontWeight: '800' },
  lockedWrap: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  lockedCard: { width: '100%', maxWidth: 340, padding: 24, alignItems: 'center', gap: 10 },
  lockedTitle: { fontSize: 19, fontWeight: '800' },
  lockedSub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  unlockBtn: { width: '100%', paddingVertical: 12, borderRadius: 14, alignItems: 'center', marginTop: 4 },
  unlockBtnText: { fontSize: 14, fontWeight: '800' },
  scroll: { padding: 16, gap: 12, paddingBottom: 40 },
  infoPill: { paddingHorizontal: 14, paddingVertical: 10, alignItems: 'center' },
  infoText: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
  emptyCard: { padding: 28, alignItems: 'center', gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '800' },
  emptySub: { fontSize: 12.5, textAlign: 'center', lineHeight: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' },
  card: { width: '48.4%', borderRadius: 16, borderWidth: 1, padding: 8, gap: 6 },
  photo: { width: '100%', height: 120, borderRadius: 12, backgroundColor: '#1E293B' },
  lockDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(15,23,42,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 13, fontWeight: '700' },
  unhideBtn: { paddingVertical: 6, borderRadius: 10, alignItems: 'center' },
  unhideText: { fontSize: 11.5, fontWeight: '800' },
});
