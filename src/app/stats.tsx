import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton } from '@/components/BackButton';
import { GlassSurface } from '@/components/GlassSurface';
import { LiquidBackdrop } from '@/components/LiquidBackdrop';
import {
  listAllExpenseTotals,
  listScrapbookEntries,
  listTrips,
} from '@/db/repository';
import { formatMinorAmount } from '@/domain/currency';
import { computeTravelStats, type TravelStatsSummary } from '@/domain/travelStats';
import { useAppTheme } from '@/theme/ThemeProvider';

export default function TravelStatsScreen() {
  const { palette } = useAppTheme();
  const router = useRouter();
  const [stats, setStats] = useState<TravelStatsSummary | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      Promise.all([listTrips(), listScrapbookEntries(), listAllExpenseTotals()]).then(
        ([trips, snaps, expenses]) => {
          if (!active) return;
          setStats(computeTravelStats(trips, snaps, expenses));
        }
      );
      return () => {
        active = false;
      };
    }, [])
  );

  const primarySpend = stats?.spendByCurrency[0];
  const maxTripCount = Math.max(1, ...(stats?.tripsBreakdown.map((t) => t.count) ?? [1]));

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]} edges={['top']}>
      <LiquidBackdrop />
      <View style={styles.header}>
        <BackButton fallbackHref="/(tabs)/settings" onPress={() => router.back()} />
        <Text style={[styles.headerTitle, { color: palette.ink }]}>
          Your {new Date().getFullYear()} in Travel
        </Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <GlassSurface variant="card" borderRadius={22} style={styles.heroCard}>
          <Text style={[styles.heroHeadline, { color: palette.ink }]}>
            {stats ? `${stats.totalTrips} Trips • ${stats.totalMemories} Memories` : 'Loading...'}
          </Text>
          {stats ? (
            <View style={[styles.distPill, { backgroundColor: palette.accentSoft }]}>
              <Text style={[styles.distText, { color: palette.accent }]}>
                📍 {stats.totalDistanceKm.toLocaleString()} km traveled
              </Text>
            </View>
          ) : null}
        </GlassSurface>

        <View style={styles.grid}>
          <GlassSurface variant="card" borderRadius={18} style={styles.tile}>
            <Text style={[styles.tileVal, { color: palette.ink }]}>
              {stats?.uniquePlaces ?? 0}
            </Text>
            <Text style={[styles.tileLbl, { color: palette.sub }]}>📍 Places</Text>
          </GlassSurface>

          <GlassSurface variant="card" borderRadius={18} style={styles.tile}>
            <Text style={[styles.tileVal, { color: palette.ink }]} numberOfLines={1}>
              {primarySpend
                ? formatMinorAmount(primarySpend.totalMinor, primarySpend.currencyCode)
                : '—'}
            </Text>
            <Text style={[styles.tileLbl, { color: palette.sub }]}>
              {primarySpend ? `${primarySpend.currencyCode} spent` : 'No expenses'}
            </Text>
          </GlassSurface>

          <GlassSurface variant="card" borderRadius={18} style={styles.tile}>
            <Text style={[styles.tileVal, { color: palette.ink }]}>
              {stats?.favoritesCount ?? 0}
            </Text>
            <Text style={[styles.tileLbl, { color: palette.warm }]}>★ Favorites</Text>
          </GlassSurface>

          <GlassSurface variant="card" borderRadius={18} style={styles.tile}>
            <Text style={[styles.tileVal, { color: palette.ink }]} numberOfLines={1}>
              {stats?.topVibe ? `${stats.topVibe.emoji} ${stats.topVibe.label}` : '—'}
            </Text>
            <Text style={[styles.tileLbl, { color: palette.sub }]}>Top vibe</Text>
          </GlassSurface>
        </View>

        {stats && stats.tripsBreakdown.length > 0 ? (
          <GlassSurface variant="card" borderRadius={20} style={styles.breakdownCard}>
            <Text style={[styles.sectionTitle, { color: palette.ink }]}>Trips Breakdown</Text>
            {stats.tripsBreakdown.map((t) => {
              const pct = Math.round((t.count / maxTripCount) * 100);
              return (
                <View key={t.tripId} style={styles.barRow}>
                  <View style={styles.barLabelRow}>
                    <Text style={[styles.barLabel, { color: palette.ink }]} numberOfLines={1}>
                      {t.emoji} {t.title}
                    </Text>
                    <Text style={[styles.barCount, { color: palette.sub }]}>
                      {t.count} {t.count === 1 ? 'snap' : 'snaps'}
                    </Text>
                  </View>
                  <View style={[styles.barTrack, { backgroundColor: palette.tile }]}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          width: `${Math.max(t.count > 0 ? 8 : 0, pct)}%`,
                          backgroundColor: palette.accent,
                        },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
          </GlassSurface>
        ) : null}
      </ScrollView>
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
  scroll: { padding: 16, gap: 14, paddingBottom: 40 },
  heroCard: { padding: 20, alignItems: 'center', gap: 10 },
  heroHeadline: { fontSize: 21, fontWeight: '800', textAlign: 'center' },
  distPill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999 },
  distText: { fontSize: 12.5, fontWeight: '800' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'space-between',
  },
  tile: {
    width: '48.4%',
    padding: 16,
    gap: 4,
    alignItems: 'center',
  },
  tileVal: { fontSize: 19, fontWeight: '800' },
  tileLbl: { fontSize: 12, fontWeight: '600' },
  breakdownCard: { padding: 16, gap: 12 },
  sectionTitle: { fontSize: 14, fontWeight: '800' },
  barRow: { gap: 5 },
  barLabelRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  barLabel: { fontSize: 13, fontWeight: '700', flex: 1 },
  barCount: { fontSize: 12, fontWeight: '600' },
  barTrack: { height: 7, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: 7, borderRadius: 4 },
});
