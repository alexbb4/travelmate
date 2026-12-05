import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmDialog, type ConfirmDialogState } from '@/components/ConfirmDialog';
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
  listReminders,
  listScrapbookEntries,
  listTrips,
  updateScrapbookEntry,
  type ReminderRecord,
  type ScrapbookEntry,
  type Trip,
} from '@/db/repository';
import { filterScrapbookEntries } from '@/domain/scrapbookTimeline';
import {
  appendPhotosToMediaList,
  serializeScrapbookMediaList,
} from '@/domain/scrapbookMedia';
import {
  pickImageFromCamera,
  pickMultipleImagesFromGallery,
} from '@/services/media';
import { useAppTheme } from '@/theme/ThemeProvider';
import { useResponsive } from '@/theme/responsive';
import { RADII } from '@/theme/tokens';

export default function ScrapbookScreen() {
  const { palette, scrapbookViewMode, setScrapbookViewMode } = useAppTheme();
  const { horizontalPadding, galleryMaxWidth, isCompactPhone } = useResponsive();
  const router = useRouter();
  const params = useLocalSearchParams<{ tripId?: string }>();

  const [filterId, setFilterId] = useState<string>(params.tripId ?? 'all');
  const [searchQuery, setSearchQuery] = useState('');
  const [allEntries, setAllEntries] = useState<ScrapbookEntry[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [menuEntry, setMenuEntry] = useState<ScrapbookEntry | null>(null);
  const [linkTarget, setLinkTarget] = useState<ScrapbookEntry | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (params.tripId) {
      setFilterId(params.tripId);
    }
  }, [params.tripId]);

  const loadData = useCallback(async () => {
    const [tripRows, entryRows, reminderRows] = await Promise.all([
      listTrips(),
      listScrapbookEntries(),
      listReminders(),
    ]);
    setTrips(tripRows);
    setAllEntries(entryRows);
    setReminders(reminderRows);
  }, []);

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

  const visibleEntries = useMemo(
    () =>
      filterScrapbookEntries(allEntries, {
        tripFilter: filterId,
        query: searchQuery,
      }),
    [allEntries, filterId, searchQuery]
  );

  const handleCapture = async (source: 'camera' | 'gallery') => {
    try {
      const targetTripId =
        filterId !== 'all' && filterId !== 'everyday' ? filterId : null;

      if (source === 'camera') {
        const uri = await pickImageFromCamera();
        if (!uri) return;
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
    }
  };

  const handleOpenEntry = (entry: ScrapbookEntry) => {
    router.push({ pathname: '/scrapbook/[id]', params: { id: entry.id } });
  };

  const handleDeleteEntry = (entry: ScrapbookEntry) => {
    setConfirmDialog({
      title: 'Delete Snap?',
      message: `Remove "${entry.title}" from Scrapbook?`,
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

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]} edges={['top']}>
      {/* Clean Header + Icon-Only 3-Way Switcher + Compact Camera */}
      <View
        style={[
          styles.header,
          containerBound,
          { paddingHorizontal: horizontalPadding },
        ]}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            style={[
              styles.title,
              { color: palette.ink },
              isCompactPhone && { fontSize: 19 },
            ]}
            numberOfLines={1}
          >
            Memories
          </Text>
          <Text style={[styles.subtitle, { color: palette.sub }]}>
            {visibleEntries.length}{' '}
            {visibleEntries.length === 1 ? 'snap' : 'snaps'}
          </Text>
        </View>

        <View style={[styles.headerControls, isCompactPhone && { gap: 6 }]}>
          <ScrapbookViewSwitcher
            mode={scrapbookViewMode}
            onChange={(next) => setScrapbookViewMode(next)}
          />
          <Pressable
            onPress={() => handleCapture('camera')}
            accessibilityLabel="Quick Snap Photo"
            style={[styles.camBtn, { backgroundColor: palette.warm }]}
          >
            <Text style={styles.camIcon}>📸</Text>
          </Pressable>
        </View>
      </View>

      {/* Search Bar */}
      <View
        style={[
          styles.searchWrap,
          containerBound,
          { paddingHorizontal: horizontalPadding },
        ]}
      >
        <View
          style={[
            styles.searchBox,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.searchIcon, { color: palette.muted }]}>🔍</Text>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search places, captions, pins..."
            placeholderTextColor={palette.muted}
            style={[styles.searchInput, { color: palette.ink }]}
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
              <Text style={[styles.clearText, { color: palette.muted }]}>✕</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Story Reels / Trip Filter Strip */}
      <View style={containerBound}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.reelsRow,
            { paddingHorizontal: horizontalPadding },
          ]}
        >
          {reels.map((reel) => {
            const active = filterId === reel.id;
            return (
              <Pressable
                key={reel.id}
                onPress={() => setFilterId(reel.id)}
                style={[
                  styles.reelChip,
                  {
                    backgroundColor: active ? palette.accentSoft : palette.card,
                    borderColor: active ? palette.accent : palette.border,
                  },
                ]}
              >
                <Text style={styles.reelEmoji}>{reel.icon}</Text>
                <Text
                  style={[
                    styles.reelLabel,
                    { color: active ? palette.accent : palette.ink },
                  ]}
                  numberOfLines={1}
                >
                  {reel.label}
                </Text>
                <View
                  style={[
                    styles.reelCountBadge,
                    { backgroundColor: active ? palette.accent : palette.tile },
                  ]}
                >
                  <Text
                    style={[
                      styles.reelCountText,
                      { color: active ? palette.accentInk : palette.sub },
                    ]}
                  >
                    {reel.count}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Active View Body */}
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          containerBound,
          { paddingHorizontal: horizontalPadding },
        ]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {visibleEntries.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <Text style={styles.emptyEmoji}>{allEntries.length === 0 ? '📷' : '🔍'}</Text>
            <Text style={[styles.emptyTitle, { color: palette.ink }]}>
              {allEntries.length === 0 ? 'Capture your first memory' : 'No matching snaps'}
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
      </ScrollView>

      <ScrapbookCardActions
        entry={menuEntry}
        tripLabel={
          menuEntry?.tripId && tripNameMap[menuEntry.tripId]
            ? `${tripNameMap[menuEntry.tripId].emoji} ${tripNameMap[menuEntry.tripId].title}`
            : 'Everyday'
        }
        onClose={() => setMenuEntry(null)}
        onLinkTrip={setLinkTarget}
        onEditMarkup={handleOpenEntry}
        onSharePostcard={(entry) =>
          router.push({ pathname: '/scrapbook/postcard', params: { entryId: entry.id } })
        }
        onSetReminder={(entry) =>
          router.push({
            pathname: '/reminder',
            params: { targetType: 'scrapbook', targetId: entry.id },
          })
        }
        onDelete={handleDeleteEntry}
      />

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

      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: { fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  subtitle: { fontSize: 11, fontWeight: '600', marginTop: 1 },
  headerControls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  camBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  camIcon: { fontSize: 15 },
  searchWrap: { paddingHorizontal: 16, paddingBottom: 8 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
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
});
