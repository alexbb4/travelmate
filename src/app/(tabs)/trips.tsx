import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { TripSnapsModal } from '@/components/TripSnapsModal';
import {
  getTripMembers,
  listScrapbookEntries,
  listTrips,
  listTripExpenses,
  listTripSettlements,
  type ScrapbookEntry,
  type Trip,
} from '@/db/repository';
import { formatMinorAmount } from '@/domain/currency';
import { summarizeTripByCurrency, type CurrencySummary, type ExpenseRecord } from '@/domain/settlement';
import { useAppTheme } from '@/theme/ThemeProvider';
import { useResponsive } from '@/theme/responsive';
import { RADII } from '@/theme/tokens';

interface TripCardData {
  trip: Trip;
  memberCount: number;
  summaries: CurrencySummary[];
  latestExpense: ExpenseRecord | null;
  scrapbookCount: number;
}

export default function TripsScreen() {
  const { palette, ownerPersonId } = useAppTheme();
  const { galleryMaxWidth, horizontalPadding, tripColumns } = useResponsive();
  const router = useRouter();
  const [items, setItems] = useState<TripCardData[]>([]);
  const [allScrapbook, setAllScrapbook] = useState<ScrapbookEntry[]>([]);
  const [snapPickerTrip, setSnapPickerTrip] = useState<Trip | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadTrips = useCallback(async () => {
    const [trips, entries] = await Promise.all([listTrips(), listScrapbookEntries()]);
    setAllScrapbook(entries);
    const countByTrip: Record<string, number> = {};
    for (const e of entries) {
      if (e.tripId) countByTrip[e.tripId] = (countByTrip[e.tripId] ?? 0) + 1;
    }

    const enriched = await Promise.all(
      trips.map(async (trip) => {
        const [members, expenses, settlements] = await Promise.all([
          getTripMembers(trip.id),
          listTripExpenses(trip.id),
          listTripSettlements(trip.id),
        ]);
        const summaries = summarizeTripByCurrency({
          expenses,
          settlements,
          memberIds: members.map((m) => m.id),
          ownerPersonId,
        });
        return {
          trip,
          memberCount: members.length,
          summaries,
          latestExpense: expenses[0] ?? null,
          scrapbookCount: countByTrip[trip.id] ?? 0,
        };
      })
    );
    setItems(enriched);
  }, [ownerPersonId]);

  useFocusEffect(
    useCallback(() => {
      loadTrips();
    }, [loadTrips])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadTrips();
    setRefreshing(false);
  };

  const boundStyle = {
    width: '100%' as const,
    maxWidth: galleryMaxWidth,
    alignSelf: 'center' as const,
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]} edges={['top']}>
      <View
        style={[
          styles.header,
          boundStyle,
          { paddingHorizontal: horizontalPadding },
        ]}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.title, { color: palette.ink }]} numberOfLines={1}>
            Trips Wallet
          </Text>
          <Text style={[styles.subtitle, { color: palette.sub }]}>
            Travel passes & shared bills
          </Text>
        </View>
        <Pressable
          onPress={() => router.push('/trip/create')}
          style={[styles.newBtn, { backgroundColor: palette.ink }]}
        >
          <Text style={[styles.newBtnText, { color: palette.bg }]}>+ Trip</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          boundStyle,
          { paddingHorizontal: horizontalPadding },
          tripColumns === 2 && styles.scrollTwoCol,
        ]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {items.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <Text style={styles.emptyEmoji}>🧳</Text>
            <Text style={[styles.emptyTitle, { color: palette.ink }]}>
              No trips yet
            </Text>
            <Text style={[styles.emptyBody, { color: palette.sub }]}>
              Create your first trip pass, pick friends from Saved People, and log bills in seconds.
            </Text>
            <Pressable
              onPress={() => router.push('/trip/create')}
              style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
            >
              <Text style={[styles.primaryBtnText, { color: palette.accentInk }]}>
                + Create First Trip
              </Text>
            </Pressable>
          </View>
        ) : (
          items.map(({ trip, memberCount, summaries, latestExpense, scrapbookCount }) => {
            const primarySummary = summaries[0];
            const currencyBadges =
              summaries.length > 0
                ? summaries.map((s) => s.currencyCode).join(' / ')
                : trip.defaultCurrency;
            const allSettled = summaries.length > 0 && summaries.every((s) => s.isSettled);

            return (
              <View
                key={trip.id}
                style={[
                  styles.passBlock,
                  tripColumns === 2 && { width: '48.8%' },
                ]}
              >
                <View
                  style={[
                    styles.passCard,
                    { backgroundColor: palette.card, borderColor: palette.border },
                  ]}
                >
                  <View style={styles.passTop}>
                    <View style={styles.passTopRow}>
                      <View
                        style={[
                          styles.badge,
                          { backgroundColor: palette.accentSoft },
                        ]}
                      >
                        <Text style={[styles.badgeText, { color: palette.accent }]}>
                          {allSettled ? 'SETTLED ✓' : 'ACTIVE PASS'} • {currencyBadges}
                        </Text>
                      </View>
                      <View style={styles.passTopRight}>
                        <Text style={[styles.memberText, { color: palette.muted }]}>
                          {memberCount} {memberCount === 1 ? 'Person' : 'People'}
                        </Text>
                        <Pressable
                          onPress={() =>
                            router.push({
                              pathname: '/trip/create',
                              params: { tripId: trip.id },
                            })
                          }
                          style={[styles.editPill, { backgroundColor: palette.tile }]}
                        >
                          <Text style={[styles.editPillText, { color: palette.ink }]}>
                            ✏️
                          </Text>
                        </Pressable>
                      </View>
                    </View>

                    <View style={styles.passMainRow}>
                      <View style={styles.passTitleCol}>
                        <Text style={[styles.tripTitle, { color: palette.ink }]}>
                          {trip.emoji} {trip.title}
                        </Text>
                        <Text style={[styles.tripDates, { color: palette.sub }]}>
                          {trip.startDate || trip.endDate
                            ? `${trip.startDate ?? ''} ${trip.endDate ? `– ${trip.endDate}` : ''}`.trim()
                            : 'Ongoing trip'}
                        </Text>
                      </View>
                      <View style={styles.passTotalCol}>
                        <Text style={[styles.totalLabel, { color: palette.muted }]}>
                          Total
                        </Text>
                        <Text style={[styles.totalValue, { color: palette.ink }]}>
                          {primarySummary
                            ? formatMinorAmount(
                                primarySummary.totalSpendMinor,
                                primarySummary.currencyCode
                              )
                            : formatMinorAmount(0, trip.defaultCurrency)}
                        </Text>
                        {summaries.length > 1 ? (
                          <Text style={[styles.extraCurrencies, { color: palette.warm }]}>
                            +{summaries.length - 1} more currency
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.passFooter,
                      { backgroundColor: palette.tile, borderTopColor: palette.border },
                    ]}
                  >
                    <Text
                      style={[
                        styles.netText,
                        {
                          color:
                            !primarySummary || primarySummary.ownerNetMinor >= 0
                              ? palette.accent
                              : palette.danger,
                        },
                      ]}
                    >
                      {!primarySummary
                        ? 'No bills yet'
                        : primarySummary.ownerNetMinor > 0
                        ? `You get ${formatMinorAmount(
                            primarySummary.ownerNetMinor,
                            primarySummary.currencyCode,
                            { signed: true }
                          )}`
                        : primarySummary.ownerNetMinor < 0
                        ? `You owe ${formatMinorAmount(
                            Math.abs(primarySummary.ownerNetMinor),
                            primarySummary.currencyCode
                          )}`
                        : 'You are settled ✓'}
                    </Text>

                    <View style={styles.footerActions}>
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/expense/add', params: { tripId: trip.id } })
                        }
                        style={[styles.actionBtn, { backgroundColor: palette.ink }]}
                      >
                        <Text style={[styles.actionBtnText, { color: palette.bg }]}>
                          + Expense
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: '/trip/[id]/settle',
                            params: { id: trip.id },
                          })
                        }
                        style={[styles.actionBtn, { backgroundColor: palette.accent }]}
                      >
                        <Text style={[styles.actionBtnText, { color: palette.accentInk }]}>
                          Settle
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </View>

                <View style={styles.bentoRow}>
                  <Pressable
                    onPress={() =>
                      router.push({ pathname: '/expense/add', params: { tripId: trip.id } })
                    }
                    style={[
                      styles.bentoTile,
                      { backgroundColor: palette.card, borderColor: palette.border },
                    ]}
                  >
                    <Text style={[styles.bentoKicker, { color: palette.warm }]}>
                      💸 Latest Split
                    </Text>
                    <Text
                      style={[styles.bentoHeadline, { color: palette.ink }]}
                      numberOfLines={1}
                    >
                      {latestExpense
                        ? `${latestExpense.title} ${formatMinorAmount(
                            latestExpense.amountMinor,
                            latestExpense.currencyCode
                          )}`
                        : 'Log first bill'}
                    </Text>
                    <Text style={[styles.bentoSub, { color: palette.sub }]}>
                      {latestExpense
                        ? `${latestExpense.splits.length} of ${memberCount} people`
                        : 'Tap for numpad entry'}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      if (scrapbookCount === 0) {
                        setSnapPickerTrip(trip);
                      } else {
                        router.push({ pathname: '/(tabs)', params: { tripId: trip.id } });
                      }
                    }}
                    style={[
                      styles.bentoTile,
                      { backgroundColor: palette.card, borderColor: palette.border },
                    ]}
                  >
                    <View style={styles.bentoHeadRow}>
                      <Text style={[styles.bentoKicker, { color: palette.accent }]} numberOfLines={1}>
                        📷 Memories
                      </Text>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          setSnapPickerTrip(trip);
                        }}
                        hitSlop={6}
                        style={[styles.linkSnapChip, { backgroundColor: palette.accentSoft }]}
                      >
                        <Text style={[styles.linkSnapText, { color: palette.accent }]}>
                          + Link
                        </Text>
                      </Pressable>
                    </View>
                    <Text style={[styles.bentoHeadline, { color: palette.ink }]}>
                      {scrapbookCount} {scrapbookCount === 1 ? 'Snap' : 'Snaps'}
                    </Text>
                    <Text style={[styles.bentoSub, { color: palette.sub }]}>
                      {scrapbookCount === 0 ? 'Tap to attach photos' : 'View timeline →'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      <TripSnapsModal
        visible={Boolean(snapPickerTrip)}
        trip={snapPickerTrip}
        allTrips={items.map((x) => x.trip)}
        entries={allScrapbook}
        onUpdated={loadTrips}
        onClose={() => setSnapPickerTrip(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  subtitle: { fontSize: 12, marginTop: 2 },
  newBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.pill,
  },
  newBtnText: { fontSize: 12, fontWeight: '800' },
  scroll: { paddingBottom: 24, gap: 16 },
  scrollTwoCol: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  emptyCard: {
    width: '100%',
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 10,
    marginTop: 24,
  },
  emptyEmoji: { fontSize: 38 },
  emptyTitle: { fontSize: 17, fontWeight: '800' },
  emptyBody: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  primaryBtn: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: RADII.pill,
  },
  primaryBtnText: { fontSize: 13, fontWeight: '800' },
  passBlock: { gap: 10 },
  passCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    overflow: 'hidden',
  },
  passTop: { padding: 16, gap: 12 },
  passTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADII.pill },
  badgeText: { fontSize: 11, fontWeight: '800' },
  passTopRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  memberText: { fontSize: 12, fontWeight: '600' },
  editPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: RADII.pill },
  editPillText: { fontSize: 11 },
  passMainRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  passTitleCol: { flex: 1, gap: 3 },
  tripTitle: { fontSize: 18, fontWeight: '800' },
  tripDates: { fontSize: 12 },
  passTotalCol: { alignItems: 'flex-end' },
  totalLabel: { fontSize: 11 },
  totalValue: { fontSize: 20, fontWeight: '900', fontVariant: ['tabular-nums'] },
  extraCurrencies: { fontSize: 10, fontWeight: '700' },
  passFooter: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  netText: { fontSize: 12, fontWeight: '800', flexShrink: 1 },
  footerActions: { flexDirection: 'row', gap: 8 },
  actionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
  },
  actionBtnText: { fontSize: 12, fontWeight: '800' },
  bentoRow: { flexDirection: 'row', gap: 10 },
  bentoTile: {
    flex: 1,
    minWidth: 0,
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 14,
    gap: 3,
  },
  bentoHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  linkSnapChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADII.pill,
    flexShrink: 0,
  },
  linkSnapText: { fontSize: 10, fontWeight: '800' },
  bentoKicker: { fontSize: 11, fontWeight: '800', flexShrink: 1 },
  bentoHeadline: { fontSize: 13, fontWeight: '800' },
  bentoSub: { fontSize: 11 },
});
