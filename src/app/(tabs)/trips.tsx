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
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FeedSkeletonLoader, LoadMoreFooter } from '@/components/AppLoader';
import { EditPencilIcon } from '@/components/GlassIcons';
import { GlassSurface } from '@/components/GlassSurface';
import { LiquidBackdrop } from '@/components/LiquidBackdrop';
import { TripMembersModal } from '@/components/TripMembersModal';
import { TripSnapsModal } from '@/components/TripSnapsModal';
import {
  countScrapbookEntriesByTrip,
  getTripMembers,
  listScrapbookEntriesPage,
  listTripsPage,
  listTripExpenses,
  listTripItineraryItems,
  listTripPackingItems,
  listTripSettlements,
  setTripArchived,
  setTripPinned,
  type ScrapbookEntry,
  type Trip,
} from '@/db/repository';
import { formatMinorAmount } from '@/domain/currency';
import { summarizeTripByCurrency, type CurrencySummary, type ExpenseRecord } from '@/domain/settlement';
import { buildTripCountdownBanner, type TripCountdownBanner } from '@/domain/tripCountdown';
import { computeBudgetStatus } from '@/domain/tripInsights';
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
  const { palette, themeSpec, ownerPersonId } = useAppTheme();
  const { galleryMaxWidth, horizontalPadding, tripColumns } = useResponsive();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [headerHeight, setHeaderHeight] = useState(72);
  const isFloatingHeader = themeSpec.chrome.headerMode === 'floating-blur';
  const isFloatingDock = themeSpec.chrome.dockMode === 'floating-overlay';
  const isLiquid = Boolean(themeSpec.surface.liquidGlass);
  const useGlass = themeSpec.surface.useBlur;
  const [items, setItems] = useState<TripCardData[]>([]);
  const [totalTrips, setTotalTrips] = useState(0);
  const [loadingTrips, setLoadingTrips] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [allScrapbook, setAllScrapbook] = useState<ScrapbookEntry[]>([]);
  const [countByTripMap, setCountByTripMap] = useState<Record<string, number>>({});
  const [snapPickerTrip, setSnapPickerTrip] = useState<Trip | null>(null);
  const [membersModalTrip, setMembersModalTrip] = useState<Trip | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [countdownBanner, setCountdownBanner] = useState<TripCountdownBanner | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const TRIP_PAGE_SIZE = 20;

  const enrichTrips = useCallback(
    async (trips: Trip[], countByTrip: Record<string, number>) =>
      Promise.all(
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
      ),
    [ownerPersonId]
  );

  const loadTrips = useCallback(async () => {
    const [pageRes, countByTrip] = await Promise.all([
      listTripsPage(TRIP_PAGE_SIZE, 0),
      countScrapbookEntriesByTrip(),
    ]);
    setCountByTripMap(countByTrip);
    setTotalTrips(pageRes.total);

    const enriched = await enrichTrips(pageRes.items, countByTrip);
    setItems(enriched);
    setLoadingTrips(false);

    try {
      const packingByTrip: Record<string, { isPacked: boolean }[]> = {};
      const itineraryByTrip: Record<
        string,
        { dayNumber: number; timeLabel: string; title: string; isDone: boolean }[]
      > = {};
      for (const t of pageRes.items) {
        if (!t.startDate) continue;
        const [pk, it] = await Promise.all([
          listTripPackingItems(t.id),
          listTripItineraryItems(t.id),
        ]);
        packingByTrip[t.id] = pk;
        itineraryByTrip[t.id] = it;
      }
      setCountdownBanner(buildTripCountdownBanner(pageRes.items, packingByTrip, itineraryByTrip));
    } catch {
      setCountdownBanner(null);
    }
  }, [enrichTrips]);

  const handleLoadMoreTrips = async () => {
    if (loadingMore || items.length >= totalTrips) return;
    setLoadingMore(true);
    try {
      const pageRes = await listTripsPage(TRIP_PAGE_SIZE, items.length);
      const enriched = await enrichTrips(pageRes.items, countByTripMap);
      setItems((prev) => [...prev, ...enriched]);
      setTotalTrips(pageRes.total);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleOpenSnapPicker = async (trip: Trip) => {
    if (allScrapbook.length === 0) {
      const page = await listScrapbookEntriesPage({ limit: 40, offset: 0 });
      setAllScrapbook(page.items);
    }
    setSnapPickerTrip(trip);
  };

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

  const headerBlock = (
    <View
      onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}
      style={[
        styles.header,
        boundStyle,
        { paddingHorizontal: horizontalPadding },
      ]}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.title, { color: palette.ink }]} numberOfLines={1}>
          Trips
        </Text>
        <Text style={[styles.subtitle, { color: palette.sub }]}>
          Trips, shared bills &amp; balances
        </Text>
      </View>
      <Pressable onPress={() => router.push('/trip/create')}>
        <GlassSurface borderRadius={999} style={styles.newBtn}>
          <Text style={[styles.newBtnText, { color: palette.ink }]}>+ New Trip</Text>
        </GlassSurface>
      </Pressable>
    </View>
  );

  return (
    <View style={[styles.safe, { backgroundColor: palette.bg }]}>
      <LiquidBackdrop />
      {useGlass ? (
        <GlassSurface
          variant="dock"
          borderRadius={0}
          style={[
            styles.floatingTopWrap,
            {
              paddingTop: insets.top + 4,
              borderLeftWidth: 0,
              borderRightWidth: 0,
              borderTopWidth: 0,
            },
          ]}
        >
          {headerBlock}
        </GlassSurface>
      ) : (
        <View
          style={[
            styles.solidTopWrap,
            {
              paddingTop: insets.top + 4,
              backgroundColor: palette.bg,
              borderBottomWidth: 1,
              borderBottomColor: palette.border,
            },
          ]}
        >
          {headerBlock}
        </View>
      )}

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          boundStyle,
          {
            paddingHorizontal: horizontalPadding,
            paddingTop: useGlass ? headerHeight + insets.top + 14 : 12,
            paddingBottom: isFloatingDock ? 104 : 24,
          },
          tripColumns === 2 && styles.scrollTwoCol,
        ]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {countdownBanner && !bannerDismissed ? (
          <GlassSurface
            variant="card"
            borderRadius={20}
            style={{
              width: '100%',
              padding: 14,
              gap: 8,
              marginBottom: 6,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View
                style={{
                  backgroundColor: palette.accentSoft,
                  paddingHorizontal: 9,
                  paddingVertical: 4,
                  borderRadius: 999,
                }}
              >
                <Text style={{ fontSize: 10.5, fontWeight: '800', color: palette.accent, letterSpacing: 0.4 }}>
                  {countdownBanner.badgeText}
                </Text>
              </View>
              <Pressable onPress={() => setBannerDismissed(true)} hitSlop={8}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: palette.muted }}>×</Text>
              </Pressable>
            </View>
            <Text style={{ fontSize: 18, fontWeight: '800', color: palette.ink }}>
              {countdownBanner.emoji} {countdownBanner.title}
            </Text>
            <Text style={{ fontSize: 12.5, fontWeight: '600', color: palette.sub }} numberOfLines={2}>
              {countdownBanner.subtitleText}
            </Text>
            {countdownBanner.totalPacking > 0 ? (
              <View
                style={{
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: palette.tile,
                  overflow: 'hidden',
                }}
              >
                <View
                  style={{
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: palette.accent,
                    width: `${Math.round(
                      (countdownBanner.packedCount / Math.max(1, countdownBanner.totalPacking)) * 100
                    )}%`,
                  }}
                />
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 2 }}>
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: '/trip/[id]/settle',
                    params: { id: countdownBanner.tripId, tab: 'tools' },
                  })
                }
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  borderRadius: 12,
                  backgroundColor: palette.accentSoft,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '800', color: palette.accent }}>
                  Open Checklist
                </Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: '/trip/[id]/settle',
                    params: { id: countdownBanner.tripId },
                  })
                }
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  borderRadius: 12,
                  backgroundColor: palette.tile,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '800', color: palette.ink }}>
                  View Plan
                </Text>
              </Pressable>
            </View>
          </GlassSurface>
        ) : null}

        {loadingTrips && items.length === 0 ? (
          <FeedSkeletonLoader count={3} />
        ) : items.length === 0 ? (
          <GlassSurface variant="card" borderRadius={22} style={styles.emptyCard}>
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
                + Create Trip
              </Text>
            </Pressable>
          </GlassSurface>
        ) : (
          (() => {
            const visibleItems = items
              .filter((x) => (showArchived ? true : !x.trip.isArchived))
              .sort((a, b) => {
                const aArch = a.trip.isArchived ? 1 : 0;
                const bArch = b.trip.isArchived ? 1 : 0;
                if (aArch !== bArch) return aArch - bArch;
                return (b.trip.isPinned ? 1 : 0) - (a.trip.isPinned ? 1 : 0);
              });
            const archivedCount = items.filter((x) => x.trip.isArchived).length;
            return (
              <>
              {visibleItems.map(({ trip, memberCount, summaries, latestExpense, scrapbookCount }) => {
            const primarySummary = summaries[0];
            const currencyBadges =
              summaries.length > 0
                ? summaries.map((s) => s.currencyCode).join(' / ')
                : trip.defaultCurrency;
            const allSettled = summaries.length > 0 && summaries.every((s) => s.isSettled);
            const openTripDetail = () =>
              router.push({ pathname: '/trip/[id]/settle', params: { id: trip.id } });

            return (
              <View
                key={trip.id}
                style={[
                  styles.passBlock,
                  tripColumns === 2 && { width: '48.8%' },
                ]}
              >
                <GlassSurface
                  variant="card"
                  borderRadius={useGlass ? 22 : 18}
                  style={styles.passCard}
                >
                  <View style={styles.passTop}>
                    <View style={styles.passTopRow}>
                      <Pressable
                        onPress={openTripDetail}
                        style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
                      >
                        <View
                          style={[
                            styles.badge,
                            {
                              backgroundColor: useGlass
                                ? palette.glassStrong
                                : palette.accentSoft,
                              borderColor: useGlass ? palette.glassBorder : 'transparent',
                              borderWidth: useGlass ? 1 : 0,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.badgeText,
                              { color: palette.accent },
                            ]}
                          >
                            {allSettled ? 'SETTLED ✓' : 'ACTIVE TRIP'} • {currencyBadges}
                          </Text>
                        </View>
                      </Pressable>
                      <View style={styles.passTopRight}>
                        <Pressable
                          onPress={async () => {
                            await setTripPinned(trip.id, !trip.isPinned);
                            await loadTrips();
                          }}
                          accessibilityLabel={trip.isPinned ? `Unpin ${trip.title}` : `Pin ${trip.title}`}
                          style={[
                            styles.editPill,
                            {
                              backgroundColor: trip.isPinned ? palette.warmSoft : useGlass ? palette.glassStrong : palette.tile,
                              borderColor: trip.isPinned ? palette.warm : useGlass ? palette.glassBorder : 'transparent',
                              borderWidth: trip.isPinned || useGlass ? 1 : 0,
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 11 }}>{trip.isPinned ? '📌' : '📍'}</Text>
                        </Pressable>
                        <Pressable
                          onPress={async () => {
                            await setTripArchived(trip.id, !trip.isArchived);
                            await loadTrips();
                          }}
                          accessibilityLabel={trip.isArchived ? `Unarchive ${trip.title}` : `Archive ${trip.title}`}
                          style={[
                            styles.editPill,
                            {
                              backgroundColor: trip.isArchived ? palette.accentSoft : useGlass ? palette.glassStrong : palette.tile,
                              borderColor: trip.isArchived ? palette.accent : useGlass ? palette.glassBorder : 'transparent',
                              borderWidth: trip.isArchived || useGlass ? 1 : 0,
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 11 }}>{trip.isArchived ? '↩️' : '📦'}</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => setMembersModalTrip(trip)}
                          accessibilityLabel={`View ${trip.title} members`}
                          style={[
                            styles.editPill,
                            {
                              backgroundColor: useGlass ? palette.glassStrong : palette.tile,
                              borderColor: useGlass ? palette.glassBorder : 'transparent',
                              borderWidth: useGlass ? 1 : 0,
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 4,
                            },
                          ]}
                        >
                          <Text style={[styles.memberText, { color: palette.ink, fontWeight: '800' }]}>
                            👥 {memberCount}
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            if (scrapbookCount === 0) {
                              handleOpenSnapPicker(trip);
                            } else {
                              router.push({
                                pathname: '/(tabs)',
                                params: { tripId: trip.id, from: 'trips' },
                              });
                            }
                          }}
                          style={[
                            styles.editPill,
                            {
                              backgroundColor: useGlass ? palette.glassStrong : palette.tile,
                              borderColor: useGlass ? palette.glassBorder : 'transparent',
                              borderWidth: useGlass ? 1 : 0,
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 4,
                            },
                          ]}
                        >
                          <Text style={[styles.memberText, { color: palette.sub }]}>
                            📷 {scrapbookCount}
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() =>
                            router.push({
                              pathname: '/trip/create',
                              params: { tripId: trip.id },
                            })
                          }
                          accessibilityLabel={`Edit ${trip.title}`}
                          style={[
                            styles.editPill,
                            {
                              backgroundColor: useGlass ? palette.glassStrong : palette.tile,
                              borderColor: useGlass ? palette.glassBorder : 'transparent',
                              borderWidth: useGlass ? 1 : 0,
                            },
                          ]}
                        >
                          <EditPencilIcon color={palette.sub} size={13} />
                        </Pressable>
                      </View>
                    </View>

                    <Pressable
                      onPress={openTripDetail}
                      style={({ pressed }) => [
                        { gap: 10 },
                        pressed && { opacity: 0.84 },
                      ]}
                    >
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
                          <Text
                            style={{
                              fontSize: 10,
                              fontWeight: '800',
                              letterSpacing: 1.2,
                              color: palette.accent,
                              marginTop: 2,
                            }}
                          >
                            HOME ──✈── {trip.title.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase() || 'TRP'}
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

                      {trip.budgetCapMinor && trip.budgetCapMinor > 0 ? (() => {
                        const spent =
                          summaries.find((s) => s.currencyCode === trip.defaultCurrency)
                            ?.totalSpendMinor ?? 0;
                        const b = computeBudgetStatus(trip.budgetCapMinor, spent);
                        const barColor =
                          b.tone === 'over'
                            ? palette.danger
                            : b.tone === 'warning'
                            ? palette.warm
                            : palette.accent;
                        return (
                          <View style={styles.budgetWrap}>
                            <View style={styles.budgetHead}>
                              <Text style={[styles.budgetText, { color: palette.sub }]}>
                                🎯 Budget: {formatMinorAmount(b.spentMinor, trip.defaultCurrency)} /{' '}
                                {formatMinorAmount(b.capMinor, trip.defaultCurrency)}
                              </Text>
                              <Text style={[styles.budgetPct, { color: barColor }]}>
                                {b.tone === 'over'
                                  ? `Over by ${formatMinorAmount(
                                      Math.abs(b.remainingMinor),
                                      trip.defaultCurrency
                                    )}`
                                  : `${b.percentUsed}%`}
                              </Text>
                            </View>
                            <View
                              style={[
                                styles.budgetTrack,
                                { backgroundColor: useGlass ? palette.glassStrong : palette.tile },
                              ]}
                            >
                              <View
                                style={[
                                  styles.budgetFill,
                                  {
                                    backgroundColor: barColor,
                                    width: `${Math.min(100, b.percentUsed)}%`,
                                  },
                                ]}
                              />
                            </View>
                          </View>
                        );
                      })() : null}

                      <View style={styles.detailHintRow}>
                        <Text style={[styles.detailHintText, { color: palette.accent }]}>
                          Tap to view itinerary, bills &amp; balances ›
                        </Text>
                      </View>
                    </Pressable>
                  </View>

                  <View
                    style={[
                      styles.passFooter,
                      {
                        backgroundColor: useGlass ? 'transparent' : palette.tile,
                        borderTopColor: useGlass ? palette.glassBorder : palette.border,
                      },
                    ]}
                  >
                    <Pressable onPress={openTripDetail} style={{ flexShrink: 1 }}>
                      {allSettled ? (
                        <View
                          style={{
                            borderWidth: 1.8,
                            borderColor: palette.accent,
                            borderRadius: 6,
                            paddingHorizontal: 8,
                            paddingVertical: 2,
                            alignSelf: 'flex-start',
                            marginBottom: 4,
                            transform: [{ rotate: '-6deg' }],
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 10,
                              fontWeight: '900',
                              letterSpacing: 1.4,
                              color: palette.accent,
                            }}
                          >
                            SETTLED
                          </Text>
                        </View>
                      ) : null}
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
                    </Pressable>

                    <View style={styles.footerActions}>
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/expense/add', params: { tripId: trip.id } })
                        }
                      >
                        {useGlass ? (
                          <GlassSurface borderRadius={999} style={styles.actionBtn}>
                            <Text style={[styles.actionBtnText, { color: palette.ink }]}>
                              + Expense
                            </Text>
                          </GlassSurface>
                        ) : (
                          <View style={[styles.actionBtn, { backgroundColor: palette.ink }]}>
                            <Text style={[styles.actionBtnText, { color: palette.bg }]}>
                              + Expense
                            </Text>
                          </View>
                        )}
                      </Pressable>
                      <Pressable
                        onPress={openTripDetail}
                      >
                        {useGlass ? (
                          <GlassSurface
                            borderRadius={999}
                            style={[
                              styles.actionBtn,
                              {
                                backgroundColor: palette.glassStrong,
                                borderColor: palette.glassBorder,
                              },
                            ]}
                          >
                            <Text style={[styles.actionBtnText, { color: palette.accent }]}>
                              ✓ Settle
                            </Text>
                          </GlassSurface>
                        ) : (
                          <View style={[styles.actionBtn, { backgroundColor: palette.accent }]}>
                            <Text style={[styles.actionBtnText, { color: palette.accentInk }]}>
                              Settle
                            </Text>
                          </View>
                        )}
                      </Pressable>
                    </View>
                  </View>
                </GlassSurface>

                {!useGlass ? (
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
                          : 'Tap to add an expense'}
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
                            handleOpenSnapPicker(trip);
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
                ) : null}
              </View>
            );
          })}
          {archivedCount > 0 ? (
            <Pressable
              onPress={() => setShowArchived((v) => !v)}
              style={{ width: '100%', marginTop: 4 }}
            >
              <GlassSurface
                variant="card"
                borderRadius={16}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingHorizontal: 14,
                  paddingVertical: 11,
                }}
              >
                <Text style={{ fontSize: 13, fontWeight: '800', color: palette.ink }}>
                  📦 Archived Trips ({archivedCount})
                </Text>
                <Text style={{ fontSize: 12, fontWeight: '700', color: palette.muted }}>
                  {showArchived ? 'Hide ▴' : 'Show ▾'}
                </Text>
              </GlassSurface>
            </Pressable>
          ) : null}
          </>
          );
          })()
        )}

        <LoadMoreFooter
          loadedCount={items.length}
          totalCount={totalTrips}
          loadingMore={loadingMore}
          onLoadMore={handleLoadMoreTrips}
          itemNoun="trips"
        />
      </ScrollView>

      <TripSnapsModal
        visible={Boolean(snapPickerTrip)}
        trip={snapPickerTrip}
        allTrips={items.map((x) => x.trip)}
        entries={allScrapbook}
        onUpdated={loadTrips}
        onClose={() => setSnapPickerTrip(null)}
      />

      <TripMembersModal
        visible={Boolean(membersModalTrip)}
        trip={membersModalTrip}
        onUpdated={loadTrips}
        onClose={() => setMembersModalTrip(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  floatingTopWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
  },
  solidTopWrap: {
    zIndex: 20,
  },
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
    borderRadius: 12,
  },
  detailHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  detailHintText: {
    fontSize: 11,
    fontWeight: '700',
  },
  newBtnText: { fontSize: 12, fontWeight: '700' },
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
    borderRadius: 18,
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
    borderRadius: 12,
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
  budgetWrap: { marginTop: 4, gap: 4 },
  budgetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  budgetText: { fontSize: 11, fontWeight: '700' },
  budgetPct: { fontSize: 11, fontWeight: '900' },
  budgetTrack: { height: 6, borderRadius: 999, overflow: 'hidden' },
  budgetFill: { height: '100%', borderRadius: 999 },
});
