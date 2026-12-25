import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  listAllVisibleScrapbookEntries,
  listTimeCapsuleEntries,
  listTripExpenses,
  listTrips,
} from '@/db/repository';
import { computeExplorerBadges, type ExplorerBadge } from '@/domain/badges';
import { haversineKm } from '@/domain/mapPath';
import { useAppTheme } from '@/theme/ThemeProvider';

export default function TrophyShelfScreen() {
  const { palette } = useAppTheme();
  const router = useRouter();
  const [badges, setBadges] = useState<ExplorerBadge[]>([]);
  const [tripCount, setTripCount] = useState(0);

  const load = useCallback(async () => {
    const [trips, snaps, capsules] = await Promise.all([
      listTrips(),
      listAllVisibleScrapbookEntries(),
      listTimeCapsuleEntries(),
    ]);
    setTripCount(trips.length);

    let expenseCount = 0;
    for (const t of trips) {
      const exps = await listTripExpenses(t.id);
      expenseCount += exps.length;
    }

    const gpsStops = snaps
      .filter((s) => s.latitude != null && s.longitude != null)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    let totalDistanceKm = 0;
    for (let i = 1; i < gpsStops.length; i += 1) {
      totalDistanceKm += haversineKm(
        { latitude: gpsStops[i - 1].latitude!, longitude: gpsStops[i - 1].longitude! },
        { latitude: gpsStops[i].latitude!, longitude: gpsStops[i].longitude! }
      );
    }

    const hasNightSnap = snaps.some((s) => {
      const h = new Date(s.createdAt).getHours();
      return h >= 23 || h < 4;
    });
    const hasSunriseSnap = snaps.some((s) => {
      const h = new Date(s.createdAt).getHours();
      return h >= 4 && h < 7;
    });
    const uniqueLocationsCount = new Set(
      snaps.map((s) => (s.locationLabel || '').trim().toLowerCase()).filter(Boolean)
    ).size;

    setBadges(
      computeExplorerBadges({
        tripCount: trips.length,
        memoryCount: snaps.length,
        favoriteCount: snaps.filter((s) => s.isFavorite).length,
        voiceNoteCount: snaps.filter((s) => Boolean(s.audioUri)).length,
        gpsStopCount: gpsStops.length,
        totalDistanceKm,
        expenseCount,
        capsuleCount: capsules.length,
        hasNightSnap,
        hasSunriseSnap,
        uniqueLocationsCount,
      })
    );
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const unlockedCount = badges.filter((b) => b.unlocked).length;
  const streakPct = Math.min(100, Math.round((tripCount / 5) * 100));

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={[styles.backBtn, { backgroundColor: palette.card, borderColor: palette.border }]}
        >
          <Text style={[styles.backText, { color: palette.ink }]}>{'<'}</Text>
        </Pressable>
        <Text style={[styles.title, { color: palette.ink, flex: 1 }]}>Trophy Shelf</Text>
        <View style={styles.countPill}>
          <Text style={styles.countText}>
            {unlockedCount} / {badges.length}
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.streakCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <View style={styles.streakRow}>
            <Text style={[styles.streakTitle, { color: palette.ink }]}>🔥 Journey Streak: {tripCount} Trips</Text>
            <Text style={{ fontSize: 12, fontWeight: '800', color: palette.accent }}>Next Tier: 5</Text>
          </View>
          <View style={[styles.track, { backgroundColor: palette.tile }]}>
            <View style={[styles.fill, { width: `${streakPct}%`, backgroundColor: palette.accent }]} />
          </View>
        </View>

        <View style={styles.grid}>
          {badges.map((b) => (
            <View
              key={b.id}
              style={[
                styles.badgeCard,
                {
                  backgroundColor: b.unlocked ? palette.card : palette.tile,
                  borderColor: b.unlocked ? b.ringColor : palette.border,
                  opacity: b.unlocked ? 1 : 0.72,
                },
              ]}
            >
              <View
                style={[
                  styles.medal,
                  {
                    backgroundColor: b.unlocked ? b.gradient[0] : '#CBD5E1',
                    borderColor: b.unlocked ? b.ringColor : '#94A3B8',
                  },
                ]}
              >
                <Text style={{ fontSize: 24 }}>{b.unlocked ? b.emoji : '🔒'}</Text>
              </View>
              <Text style={[styles.badgeTitle, { color: palette.ink }]} numberOfLines={1}>
                {b.title}
              </Text>
              <Text style={[styles.badgeSub, { color: palette.sub }]} numberOfLines={1}>
                {b.subtitle}
              </Text>
              <View style={[styles.miniTrack, { backgroundColor: palette.border }]}>
                <View
                  style={[
                    styles.miniFill,
                    { width: `${b.progressPct}%`, backgroundColor: b.unlocked ? '#059669' : '#64748B' },
                  ]}
                />
              </View>
              <Text style={[styles.progText, { color: b.unlocked ? '#059669' : palette.sub }]}>
                {b.progressText}
              </Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  backBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  backText: { fontSize: 18, fontWeight: '800' },
  title: { fontSize: 20, fontWeight: '900' },
  countPill: { backgroundColor: '#FEF3C7', borderColor: '#F59E0B', borderWidth: 1, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999 },
  countText: { color: '#92400E', fontSize: 12, fontWeight: '900' },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  streakCard: { borderRadius: 18, borderWidth: 1, padding: 14, gap: 10 },
  streakRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  streakTitle: { fontSize: 14, fontWeight: '800' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 },
  badgeCard: { width: '48%', borderRadius: 18, borderWidth: 1.5, padding: 14, alignItems: 'center', gap: 5 },
  medal: { width: 58, height: 58, borderRadius: 29, borderWidth: 3.5, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  badgeTitle: { fontSize: 13.5, fontWeight: '800' },
  badgeSub: { fontSize: 11 },
  miniTrack: { width: '100%', height: 5, borderRadius: 3, overflow: 'hidden', marginTop: 4 },
  miniFill: { height: 5, borderRadius: 3 },
  progText: { fontSize: 10.5, fontWeight: '800' },
});
