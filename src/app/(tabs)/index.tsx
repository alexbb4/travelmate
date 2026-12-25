import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppLoadingOverlay,
  FeedSkeletonLoader,
  LoadMoreFooter,
} from '@/components/AppLoader';
import { BackButton } from '@/components/BackButton';
import { ConfirmDialog, type ConfirmDialogState } from '@/components/ConfirmDialog';
import { CameraIcon, SearchIcon, SlidersIcon } from '@/components/GlassIcons';
import { GlassSurface } from '@/components/GlassSurface';
import { JourneyMapView } from '@/components/JourneyMapView';
import { LiquidBackdrop } from '@/components/LiquidBackdrop';
import { ScrapbookCardActions } from '@/components/ScrapbookCardActions';
import { ScrapbookViewSwitcher } from '@/components/ScrapbookViewSwitcher';
import {
  MosaicGridView,
  MasonryTimelineView,
  VerticalSpineView,
} from '@/components/ScrapbookViews';
import { TripTagModal } from '@/components/TripTagModal';
import {
  createScrapbookEntry,
  deleteScrapbookEntry,
  getAppSettings,
  listReminders,
  listScrapbookEntriesPage,
  listTrips,
  setScrapbookHidden,
  updateScrapbookEntry,
  type ReminderRecord,
  type ScrapbookEntry,
  type Trip,
} from '@/db/repository';
import { filterScrapbookEntries, findOnThisDayEntries } from '@/domain/scrapbookTimeline';
import {
  appendPhotosToMediaList,
  serializeScrapbookMediaList,
} from '@/domain/scrapbookMedia';
import { computeTripPulse, findActiveTripForDate, VIBE_TAGS } from '@/domain/tripInsights';
import {
  pickImageFromCamera,
  pickMultipleImagesFromGallery,
} from '@/services/media';
import { useAppTheme } from '@/theme/ThemeProvider';
import { useResponsive } from '@/theme/responsive';
import { RADII } from '@/theme/tokens';

export default function ScrapbookScreen() {
  const { palette, themeSpec, scrapbookViewMode, setScrapbookViewMode } = useAppTheme();
  const { horizontalPadding, galleryMaxWidth, isCompactPhone } = useResponsive();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [headerHeight, setHeaderHeight] = useState(116);
  const isFloatingHeader = themeSpec.chrome.headerMode === 'floating-blur';
  const isFloatingDock = themeSpec.chrome.dockMode === 'floating-overlay';
  const isLiquid = Boolean(themeSpec.surface.liquidGlass);
  const params = useLocalSearchParams<{ tripId?: string; from?: string }>();

  const [filterId, setFilterId] = useState<string>(params.tripId ?? 'all');
  const [returnFrom, setReturnFrom] = useState<'trips' | 'trip' | null>(
    params.from === 'trip' ? 'trip' : params.from === 'trips' ? 'trips' : null
  );
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [vibeFilter, setVibeFilter] = useState<string | null>(null);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [allEntries, setAllEntries] = useState<ScrapbookEntry[]>([]);
  const [totalEntries, setTotalEntries] = useState(0);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [savingSnap, setSavingSnap] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [menuEntry, setMenuEntry] = useState<ScrapbookEntry | null>(null);
  const [linkTarget, setLinkTarget] = useState<ScrapbookEntry | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [flashbackCollapsed, setFlashbackCollapsed] = useState(false);

  const PAGE_SIZE = 24;

  useEffect(() => {
    if (params.tripId) {
      setFilterId(params.tripId);
      setReturnFrom(params.from === 'trip' ? 'trip' : 'trips');
    }
  }, [params.tripId, params.from]);

  const loadData = useCallback(async () => {
    if (scrapbookViewMode === 'map') {
      const [tripRows, reminderRows] = await Promise.all([
        listTrips(),
        listReminders(),
      ]);
      setTrips(tripRows);
      setReminders(reminderRows);
      setRefreshNonce((n) => n + 1);
      setLoadingFeed(false);
      return;
    }

    const [tripRows, pageRes, reminderRows] = await Promise.all([
      listTrips(),
      listScrapbookEntriesPage({
        limit: PAGE_SIZE,
        offset: 0,
        tripId: filterId,
        favoritesOnly,
        vibeTag: vibeFilter,
        search: searchQuery,
      }),
      listReminders(),
    ]);
    setTrips(tripRows);
    setAllEntries(pageRes.items);
    setTotalEntries(pageRes.total);
    setReminders(reminderRows);
    setLoadingFeed(false);
  }, [scrapbookViewMode, filterId, favoritesOnly, vibeFilter, searchQuery]);

  const handleLoadMore = async () => {
    if (loadingMore || allEntries.length >= totalEntries) return;
    setLoadingMore(true);
    try {
      const pageRes = await listScrapbookEntriesPage({
        limit: PAGE_SIZE,
        offset: allEntries.length,
        tripId: filterId,
        favoritesOnly,
        vibeTag: vibeFilter,
        search: searchQuery,
      });
      setAllEntries((prev) => [...prev, ...pageRes.items]);
      setTotalEntries(pageRes.total);
    } finally {
      setLoadingMore(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const tripNameMap = useMemo(() => {
    const map: Record<string, Trip> = {};
    for (const t of trips) map[t.id] = t;
    return map;
  }, [trips]);

  const reminderByTarget = useMemo(() => {
    const map: Record<string, ReminderRecord> = {};
    for (const r of reminders) {
      if (r.targetType === 'scrapbook') map[r.targetId] = r;
    }
    return map;
  }, [reminders]);

  const countsByFilter = useMemo(() => {
    const counts: Record<string, number> = { all: allEntries.length, everyday: 0 };
    for (const e of allEntries) {
      if (e.tripId === null) counts.everyday += 1;
      else counts[e.tripId] = (counts[e.tripId] ?? 0) + 1;
    }
    return counts;
  }, [allEntries]);

  const onThisDay = useMemo(
    () => findOnThisDayEntries(allEntries, new Date(), 6),
    [allEntries]
  );

  const visibleEntries = useMemo(() => {
    const base = filterScrapbookEntries(allEntries, {
      tripFilter: filterId,
      query: searchQuery,
    });
    return base.filter((e) => {
      if (favoritesOnly && !e.isFavorite) return false;
      if (vibeFilter && e.vibeTag !== vibeFilter) return false;
      return true;
    });
  }, [allEntries, filterId, searchQuery, favoritesOnly, vibeFilter]);

  const pulse = useMemo(() => computeTripPulse(visibleEntries), [visibleEntries]);

  const handleCapture = async (source: 'camera' | 'gallery') => {
    try {
      const activeTrip = filterId === 'all' ? findActiveTripForDate(trips) : null;
      const targetTripId =
        filterId === 'everyday'
          ? null
          : filterId !== 'all'
          ? filterId
          : activeTrip?.id ?? null;

      if (source === 'camera') {
        const settings = await getAppSettings();
        const uri = await pickImageFromCamera(settings.autoSaveGallery);
        if (!uri) return;
        setSavingSnap(true);
        const packed = serializeScrapbookMediaList(
          appendPhotosToMediaList([], [uri], () => 'cover')
        );
        const entry = await createScrapbookEntry({
          tripId: targetTripId,
          imageUri: packed.imageUri,
          markupsJson: packed.markupsJson,
          mediaJson: packed.mediaJson,
          title: 'New Snap',
        });
        router.push({ pathname: '/scrapbook/[id]', params: { id: entry.id } });
        return;
      }

      const uris = await pickMultipleImagesFromGallery(10);
      if (uris.length === 0) return;
      setSavingSnap(true);
      const packed = serializeScrapbookMediaList(
        appendPhotosToMediaList([], uris, (i) => (i === 0 ? 'cover' : `ph_${Date.now()}_${i}`))
      );
      const entry = await createScrapbookEntry({
        tripId: targetTripId,
        imageUri: packed.imageUri,
        markupsJson: packed.markupsJson,
        mediaJson: packed.mediaJson,
        title: uris.length > 1 ? `Photo Set (${uris.length})` : 'New Snap',
      });
      router.push({ pathname: '/scrapbook/[id]', params: { id: entry.id } });
    } catch (err) {
      setConfirmDialog({
        title: 'Photo Error',
        message: err instanceof Error ? err.message : 'Unable to capture photo',
        hideCancel: true,
      });
    } finally {
      setSavingSnap(false);
    }
  };

  const handleOpenEntry = (entry: ScrapbookEntry) => {
    router.push({
      pathname: '/scrapbook/view/[id]',
      params: {
        id: entry.id,
        ids: visibleEntries.map((e) => e.id).join(','),
      },
    });
  };

  const handleEditEntry = (entry: ScrapbookEntry) => {
    router.push({ pathname: '/scrapbook/[id]', params: { id: entry.id } });
  };

  const handleDeleteEntry = (entry: ScrapbookEntry) => {
    setConfirmDialog({
      title: 'Delete Memory?',
      message: `Remove "${entry.title}" from Memories?`,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        await deleteScrapbookEntry(entry.id);
        await loadData();
      },
    });
  };

  const reels = useMemo(
    () => [
      { id: 'all', icon: '✨', label: 'All', count: countsByFilter.all ?? 0 },
      { id: 'everyday', icon: '☕', label: 'Everyday', count: countsByFilter.everyday ?? 0 },
      ...trips.map((t) => ({
        id: t.id,
        icon: t.emoji,
        label: t.title,
        count: countsByFilter[t.id] ?? 0,
      })),
    ],
    [trips, countsByFilter]
  );

  const containerBound = {
    width: '100%' as const,
    maxWidth: galleryMaxWidth,
    alignSelf: 'center' as const,
  };

  const useGlass = themeSpec.surface.useBlur;
  const floatHeaderNow = useGlass && scrapbookViewMode !== 'map';

  const headerInner = (
    <View>
      {/* Spacious 3-Row Header */}
      <View
        style={[
          styles.header,
          containerBound,
          { paddingHorizontal: horizontalPadding, paddingBottom: 8 },
        ]}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.eyebrow, { color: palette.muted }]}>TRAVELMATE</Text>
          <View style={styles.titleRow}>
            <Text
              style={[
                styles.title,
                { color: palette.ink },
                isCompactPhone && { fontSize: 22 },
              ]}
              numberOfLines={1}
            >
              Memories
            </Text>
            <View
              style={[
                styles.countBadge,
                {
                  backgroundColor:
                    palette.mode === 'dark'
                      ? 'rgba(255,255,255,0.12)'
                      : 'rgba(15,23,42,0.07)',
                },
              ]}
            >
              <Text style={[styles.countBadgeText, { color: palette.sub }]}>
                {visibleEntries.length}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.headerControls}>
          {visibleEntries.length > 0 ? (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/scrapbook/view/[id]',
                  params: {
                    id: visibleEntries[0].id,
                    ids: visibleEntries.map((e) => e.id).join(','),
                    autoplay: '1',
                  },
                })
              }
              accessibilityLabel="Play Story Reel"
            >
              <GlassSurface borderRadius={999} style={styles.circleIconBtn}>
                <Text style={{ fontSize: 13, color: palette.ink, marginLeft: 2 }}>▶</Text>
              </GlassSurface>
            </Pressable>
          ) : null}

          {(() => {
            const activeCount =
              (filterId !== 'all' ? 1 : 0) +
              (favoritesOnly ? 1 : 0) +
              (vibeFilter ? 1 : 0);
            return (
              <Pressable
                onPress={() => setFilterSheetOpen(true)}
                accessibilityLabel="Filter Memories"
              >
                <GlassSurface
                  borderRadius={999}
                  style={[
                    styles.circleIconBtn,
                    activeCount > 0 && {
                      backgroundColor: palette.accentSoft,
                      borderColor: palette.accent,
                    },
                  ]}
                >
                  <SlidersIcon
                    color={activeCount > 0 ? palette.accent : palette.ink}
                    size={16}
                  />
                  {activeCount > 0 ? (
                    <View
                      style={[
                        styles.filterActiveDot,
                        { backgroundColor: palette.accent },
                      ]}
                    />
                  ) : null}
                </GlassSurface>
              </Pressable>
            );
          })()}
        </View>
      </View>

      {/* Row 2: Full-Width Search Pill + Row 3: Segmented View Switcher */}
      <View
        style={[
          styles.searchWrap,
          containerBound,
          { paddingHorizontal: horizontalPadding, paddingBottom: 10, gap: 10 },
        ]}
      >
        <GlassSurface borderRadius={999} style={[styles.searchBox, { width: '100%' }]}>
          <SearchIcon
            color={
              palette.mode === 'dark'
                ? 'rgba(248, 250, 252, 0.68)'
                : 'rgba(15, 23, 42, 0.52)'
            }
            size={15}
          />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search memories..."
            placeholderTextColor={
              palette.mode === 'dark'
                ? 'rgba(248, 250, 252, 0.62)'
                : 'rgba(15, 23, 42, 0.50)'
            }
            style={[styles.searchInput, { color: palette.ink }]}
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
              <Text style={[styles.clearText, { color: palette.sub }]}>✕</Text>
            </Pressable>
          ) : null}
        </GlassSurface>

        <ScrapbookViewSwitcher
          mode={scrapbookViewMode}
          variant="segmented"
          onChange={(next) => setScrapbookViewMode(next)}
        />

        {filterId !== 'all' ? (() => {
          const filteredTrip = filterId !== 'everyday' ? tripNameMap[filterId] : null;
          return (
            <View style={styles.tripContextRow}>
              <BackButton
                size={34}
                onPress={() => {
                  if (returnFrom === 'trip' && filteredTrip) {
                    router.push({
                      pathname: '/trip/[id]/settle',
                      params: { id: filteredTrip.id },
                    });
                  } else {
                    router.navigate('/(tabs)/trips');
                  }
                }}
              />

              {filteredTrip ? (
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: '/trip/[id]/settle',
                      params: { id: filteredTrip.id },
                    })
                  }
                  style={{ flex: 1, minWidth: 0 }}
                >
                  <GlassSurface borderRadius={999} style={styles.tripActiveChip}>
                    <Text
                      style={[styles.tripActiveText, { color: palette.accent }]}
                      numberOfLines={1}
                    >
                      {filteredTrip.emoji} {filteredTrip.title} ›
                    </Text>
                  </GlassSurface>
                </Pressable>
              ) : (
                <View style={{ flex: 1 }}>
                  <GlassSurface borderRadius={999} style={styles.tripActiveChip}>
                    <Text style={[styles.tripActiveText, { color: palette.accent }]} numberOfLines={1}>
                      ☕ Everyday Memories
                    </Text>
                  </GlassSurface>
                </View>
              )}

              <Pressable
                onPress={() => {
                  setFilterId('all');
                  setReturnFrom(null);
                }}
              >
                <GlassSurface borderRadius={999} style={styles.tripClearPill}>
                  <Text style={[styles.tripClearText, { color: palette.sub }]}>
                    ✕ All
                  </Text>
                </GlassSurface>
              </Pressable>
            </View>
          );
        })() : null}
      </View>
    </View>
  );

  return (
    <View style={[styles.safe, { backgroundColor: palette.bg }]}>
      <LiquidBackdrop />
      {scrapbookViewMode === 'map' ? null : floatHeaderNow ? (
        <View
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (h > 0 && Math.abs(h - headerHeight) > 1) setHeaderHeight(h);
          }}
          style={styles.floatingTopWrap}
        >
          <GlassSurface
            variant="dock"
            borderRadius={0}
            style={{
              paddingTop: insets.top + 4,
              borderLeftWidth: 0,
              borderRightWidth: 0,
              borderTopWidth: 0,
            }}
          >
            {headerInner}
          </GlassSurface>
        </View>
      ) : (
        <View
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (h > 0 && Math.abs(h - headerHeight) > 1) setHeaderHeight(h);
          }}
          style={[
            styles.solidTopWrap,
            {
              paddingTop: insets.top + 4,
              backgroundColor: useGlass ? 'transparent' : palette.bg,
              borderBottomWidth: useGlass ? 0 : 1,
              borderBottomColor: palette.border,
            },
          ]}
        >
          {headerInner}
        </View>
      )}

      {/* Active View Body */}
      {scrapbookViewMode === 'map' ? (
        <View style={{ flex: 1 }}>
          <JourneyMapView
            tripId={filterId}
            favoritesOnly={favoritesOnly}
            vibeFilter={vibeFilter}
            searchQuery={searchQuery}
            refreshNonce={refreshNonce}
            viewMode={scrapbookViewMode}
            onChangeViewMode={(next) => setScrapbookViewMode(next)}
            onOpenEntry={handleOpenEntry}
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            containerBound,
            {
              paddingHorizontal: horizontalPadding,
              paddingTop: floatHeaderNow ? headerHeight + 8 : 10,
              paddingBottom: isFloatingDock ? 104 : 24,
            },
          ]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          {onThisDay && filterId === 'all' && !searchQuery.trim() && !favoritesOnly && !vibeFilter ? (
            <GlassSurface
              variant="card"
              borderRadius={18}
              style={{ width: '100%', padding: 12, gap: 10, marginBottom: 10 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Pressable
                  onPress={() => setFlashbackCollapsed((c) => !c)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}
                >
                  <Text style={{ fontSize: 13 }}>✨</Text>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: palette.ink }} numberOfLines={1}>
                    {onThisDay.label}
                  </Text>
                  <Text style={{ fontSize: 11, color: palette.muted }}>
                    {flashbackCollapsed ? '▾' : '▴'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    const first = onThisDay.entries[0];
                    if (first) {
                      router.push({ pathname: '/scrapbook/view/[id]', params: { id: first.id } });
                    }
                  }}
                  style={{
                    backgroundColor: palette.accentSoft,
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 999,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: '800', color: palette.accent }}>
                    ▶ Play Reel
                  </Text>
                </Pressable>
              </View>
              {!flashbackCollapsed ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ flexGrow: 0, flexShrink: 0 }}
                  contentContainerStyle={{ gap: 8, alignItems: 'center' }}
                >
                  {onThisDay.entries.slice(0, 5).map((mem) => (
                    <Pressable
                      key={`otd_${mem.id}`}
                      onPress={() =>
                        router.push({ pathname: '/scrapbook/view/[id]', params: { id: mem.id } })
                      }
                      style={{
                        width: 82,
                        padding: 4,
                        borderRadius: 12,
                        backgroundColor: palette.card,
                        borderWidth: 1,
                        borderColor: palette.border,
                        gap: 3,
                      }}
                    >
                      <Image
                        source={{ uri: mem.imageUri }}
                        style={{ width: '100%', height: 64, borderRadius: 8, backgroundColor: '#1E293B' }}
                        resizeMode="cover"
                      />
                      <Text style={{ fontSize: 9.5, fontWeight: '700', color: palette.sub }} numberOfLines={1}>
                        {new Date(mem.createdAt).getFullYear()}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
            </GlassSurface>
          ) : null}

          {loadingFeed && allEntries.length === 0 ? (
          <FeedSkeletonLoader count={4} />
        ) : visibleEntries.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <Text style={styles.emptyEmoji}>{allEntries.length === 0 ? '📷' : '🔍'}</Text>
              <Text style={[styles.emptyTitle, { color: palette.ink }]}>
              {allEntries.length === 0 ? 'Capture your first memory' : 'No matching memories'}
            </Text>
            <Text style={[styles.emptyBody, { color: palette.sub }]}>
              {allEntries.length === 0
                ? 'Snap cafés, murals, receipts, or travel views—annotate with pins, set reminders, or export a social postcard.'
                : 'Try clearing the search query or switching to All Memories.'}
            </Text>
            {allEntries.length === 0 ? (
              <View style={styles.emptyActions}>
                <Pressable
                  onPress={() => handleCapture('camera')}
                  style={[styles.emptyBtn, { backgroundColor: palette.warm }]}
                >
                  <Text style={styles.emptyBtnDarkText}>📸 Open Camera</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleCapture('gallery')}
                  style={[styles.emptyBtn, { backgroundColor: palette.accent }]}
                >
                  <Text style={[styles.emptyBtnText, { color: palette.accentInk }]}>
                    🖼️ Pick Photo
                  </Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                onPress={() => {
                  setSearchQuery('');
                  setFilterId('all');
                }}
                style={[styles.emptyBtn, { backgroundColor: palette.accent }]}
              >
                <Text style={[styles.emptyBtnText, { color: palette.accentInk }]}>
                  Show All Memories
                </Text>
              </Pressable>
            )}
          </View>
        ) : scrapbookViewMode === 'masonry' ? (
          <MasonryTimelineView
            entries={visibleEntries}
            tripNameMap={tripNameMap}
            reminderByTarget={reminderByTarget}
            onOpenEntry={handleOpenEntry}
            onOpenMenu={setMenuEntry}
            onQuickLinkTrip={setLinkTarget}
          />
        ) : scrapbookViewMode === 'timeline' ? (
          <VerticalSpineView
            entries={visibleEntries}
            tripNameMap={tripNameMap}
            reminderByTarget={reminderByTarget}
            onOpenEntry={handleOpenEntry}
            onOpenMenu={setMenuEntry}
            onQuickLinkTrip={setLinkTarget}
          />
        ) : (
          <MosaicGridView
            entries={visibleEntries}
            tripNameMap={tripNameMap}
            reminderByTarget={reminderByTarget}
            onOpenEntry={handleOpenEntry}
            onOpenMenu={setMenuEntry}
          />
        )}

          <LoadMoreFooter
            loadedCount={allEntries.length}
            totalCount={totalEntries}
            loadingMore={loadingMore}
            onLoadMore={handleLoadMore}
          />
        </ScrollView>
      )}

      <ScrapbookCardActions
        entry={menuEntry}
        tripLabel={
          menuEntry?.tripId && tripNameMap[menuEntry.tripId]
            ? `${tripNameMap[menuEntry.tripId].emoji} ${tripNameMap[menuEntry.tripId].title}`
            : 'Everyday'
        }
        onClose={() => setMenuEntry(null)}
        onLinkTrip={setLinkTarget}
        onEditMarkup={handleEditEntry}
        onSharePostcard={(entry) =>
          router.push({ pathname: '/scrapbook/postcard', params: { entryId: entry.id } })
        }
        onSetReminder={(entry) =>
          router.push({
            pathname: '/reminder',
            params: { targetType: 'scrapbook', targetId: entry.id },
          })
        }
        onToggleHidden={async (entry) => {
          setMenuEntry(null);
          await setScrapbookHidden(entry.id, !entry.isHidden);
          await loadData();
        }}
        onDelete={handleDeleteEntry}
      />

      {/* Convenient Filter Bottom Sheet */}
      <Modal
        visible={filterSheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setFilterSheetOpen(false)}
      >
        <Pressable
          style={[
            styles.sheetBackdrop,
            { backgroundColor: palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)' },
          ]}
          onPress={() => setFilterSheetOpen(false)}
        >
          <Pressable onPress={(e) => e.stopPropagation()}>
            <GlassSurface variant="modal" borderRadius={24} style={styles.sheetCard}>
            <View style={styles.sheetHead}>
              <Text style={[styles.sheetTitle, { color: palette.ink }]}>
                🎛️ Filter Memories
              </Text>
              <Pressable
                onPress={() => {
                  setFilterId('all');
                  setFavoritesOnly(false);
                  setVibeFilter(null);
                  setSearchQuery('');
                }}
              >
                <Text style={{ color: palette.accent, fontSize: 12, fontWeight: '800' }}>
                  Reset All
                </Text>
              </Pressable>
            </View>

            <View
              style={[
                styles.pulseBar,
                { backgroundColor: palette.tile, borderColor: palette.border },
              ]}
            >
              <Text style={[styles.pulseItem, { color: palette.ink }]}>
                {pulse.memories} <Text style={{ color: palette.sub, fontWeight: '600' }}>memories</Text>
              </Text>
              <Text style={[styles.pulseDot, { color: palette.muted }]}>•</Text>
              <Text style={[styles.pulseItem, { color: palette.accent }]}>
                {pulse.voiceStories} <Text style={{ color: palette.sub, fontWeight: '600' }}>voice</Text>
              </Text>
              <Text style={[styles.pulseDot, { color: palette.muted }]}>•</Text>
              <Text style={[styles.pulseItem, { color: palette.warm }]}>
                {pulse.favorites} ★
              </Text>
              <Text style={[styles.pulseDot, { color: palette.muted }]}>•</Text>
              <Text style={[styles.pulseItem, { color: palette.ink }]}>
                {pulse.daysSpan}d
              </Text>
            </View>

            <Text style={[styles.sheetLabel, { color: palette.muted }]}>TRIPS &amp; ALBUMS</Text>
            <View style={styles.sheetWrap}>
              {reels.map((reel) => {
                const active = filterId === reel.id;
                return (
                  <Pressable
                    key={reel.id}
                    onPress={() => setFilterId(reel.id)}
                    style={[
                      styles.reelChip,
                      {
                        backgroundColor: active ? palette.accentSoft : palette.tile,
                        borderColor: active ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text style={styles.reelEmoji}>{reel.icon}</Text>
                    <Text
                      style={[
                        styles.reelLabel,
                        { color: active ? palette.accent : palette.ink, flexShrink: 1 },
                      ]}
                      numberOfLines={1}
                    >
                      {reel.label}
                    </Text>
                    <Text
                      style={[
                        styles.reelLabel,
                        { color: active ? palette.accent : palette.sub, flexShrink: 0 },
                      ]}
                    >
                      ({reel.count})
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.sheetLabel, { color: palette.muted }]}>FAVORITES &amp; VIBES</Text>
            <View style={styles.sheetWrap}>
              <Pressable
                onPress={() => setFavoritesOnly((v) => !v)}
                style={[
                  styles.vibeChip,
                  {
                    backgroundColor: favoritesOnly ? palette.warmSoft : palette.tile,
                    borderColor: favoritesOnly ? palette.warm : palette.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.vibeText,
                    { color: favoritesOnly ? palette.warm : palette.ink },
                  ]}
                >
                  ★ Favorites Only
                </Text>
              </Pressable>
              {VIBE_TAGS.map((v) => {
                const active = vibeFilter === v.id;
                return (
                  <Pressable
                    key={v.id}
                    onPress={() => setVibeFilter((prev) => (prev === v.id ? null : v.id))}
                    style={[
                      styles.vibeChip,
                      {
                        backgroundColor: active ? palette.accentSoft : palette.tile,
                        borderColor: active ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.vibeText,
                        { color: active ? palette.accent : palette.sub },
                      ]}
                    >
                      {v.emoji} {v.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              onPress={() => setFilterSheetOpen(false)}
              style={[styles.emptyBtn, { backgroundColor: palette.accent, alignItems: 'center' }]}
            >
              <Text style={[styles.emptyBtnText, { color: palette.accentInk }]}>
                Show {visibleEntries.length}{' '}
                {visibleEntries.length === 1 ? 'Memory' : 'Memories'}
              </Text>
            </Pressable>
            </GlassSurface>
          </Pressable>
        </Pressable>
      </Modal>

      <TripTagModal
        visible={Boolean(linkTarget)}
        trips={trips}
        selectedTripId={linkTarget?.tripId ?? null}
        entryTitle={linkTarget?.title}
        onClose={() => setLinkTarget(null)}
        onSelect={async (tripId) => {
          if (!linkTarget) return;
          await updateScrapbookEntry(linkTarget.id, { tripId });
          setLinkTarget(null);
          await loadData();
        }}
      />

      <AppLoadingOverlay visible={savingSnap} label="Saving snap..." sublabel="Preparing your memory" />
      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  countBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  countBadgeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  circleIconBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterActiveDot: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  title: { fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  subtitle: { fontSize: 11, fontWeight: '600', marginTop: 1 },
  headerControls: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  camBtn: {
    width: 32,
    height: 32,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  camIcon: { fontSize: 15 },
  searchWrap: { paddingHorizontal: 16, paddingBottom: 8 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  searchIcon: { fontSize: 13 },
  searchInput: { flex: 1, fontSize: 13, fontWeight: '600', padding: 0 },
  clearText: { fontSize: 13, fontWeight: '800' },
  reelsRow: { paddingHorizontal: 16, paddingBottom: 10, gap: 8 },
  reelChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 10,
    paddingRight: 8,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  reelEmoji: { fontSize: 13 },
  reelLabel: { fontSize: 12, fontWeight: '700', maxWidth: 110 },
  reelCountBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.pill,
  },
  reelCountText: { fontSize: 10, fontWeight: '800' },
  reelPlayBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
  },
  reelPlayText: { fontSize: 11, fontWeight: '800' },
  pulseSection: { paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
  pulseBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  pulseItem: { fontSize: 11.5, fontWeight: '800' },
  pulseDot: { fontSize: 11 },
  vibeRow: { gap: 7 },
  vibeChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  vibeText: { fontSize: 11, fontWeight: '800' },
  scroll: { paddingHorizontal: 16, paddingBottom: 24 },
  emptyCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 10,
    marginTop: 18,
  },
  emptyEmoji: { fontSize: 40 },
  emptyTitle: { fontSize: 17, fontWeight: '800' },
  emptyBody: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  emptyActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 6 },
  emptyBtn: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: RADII.pill },
  emptyBtnText: { fontSize: 13, fontWeight: '800' },
  emptyBtnDarkText: { color: '#141413', fontSize: 13, fontWeight: '800' },
  searchRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  filterBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
    borderWidth: 1,
  },
  filterBtnText: { fontSize: 12, fontWeight: '800' },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetTitle: { fontSize: 16, fontWeight: '800' },
  sheetLabel: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.7 },
  sheetWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  tripContextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  tripBackPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  tripBackText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  tripActiveChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  tripActiveText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  tripClearPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  tripClearText: {
    fontSize: 11,
    fontWeight: '800',
  },
});
