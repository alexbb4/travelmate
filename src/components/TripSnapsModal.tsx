import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  updateScrapbookEntry,
  type ScrapbookEntry,
  type Trip,
} from '@/db/repository';
import { filterScrapbookEntries } from '@/domain/scrapbookTimeline';
import { GlassSurface } from '@/components/GlassSurface';
import { KeyboardAwareContainer } from '@/components/KeyboardAwareContainer';
import { useAppTheme } from '@/theme/ThemeProvider';
import { useResponsive } from '@/theme/responsive';
import { RADII } from '@/theme/tokens';

interface TripSnapsModalProps {
  visible: boolean;
  trip: Trip | null;
  allTrips: Trip[];
  entries: ScrapbookEntry[];
  onUpdated: () => Promise<void>;
  onClose: () => void;
}

/**
 * Scalable visual 2/3-column photo thumbnail picker to attach or detach Scrapbook
 * snaps directly from a Trip, with smart Unlinked/In-Trip/All filters and live search.
 */
export function TripSnapsModal({
  visible,
  trip,
  allTrips,
  entries,
  onUpdated,
  onClose,
}: TripSnapsModalProps) {
  const { palette } = useAppTheme();
  const { masonryColumns } = useResponsive();
  const [snapFilter, setSnapFilter] = useState<string>('everyday');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);

  const unlinkedCount = useMemo(
    () => entries.filter((e) => e.tripId === null).length,
    [entries]
  );

  const linkedToTripCount = useMemo(
    () => (trip ? entries.filter((e) => e.tripId === trip.id).length : 0),
    [entries, trip]
  );

  useEffect(() => {
    if (!visible || !trip) return;
    setQuery('');
    setSnapFilter(unlinkedCount > 0 ? 'everyday' : trip.id);
  }, [visible, trip?.id]);

  const tripById = useMemo(() => {
    const map: Record<string, Trip> = {};
    for (const t of allTrips) map[t.id] = t;
    return map;
  }, [allTrips]);

  const visibleEntries = useMemo(
    () =>
      filterScrapbookEntries(entries, {
        tripFilter: snapFilter,
        query,
      }),
    [entries, snapFilter, query]
  );

  if (!visible || !trip) return null;

  const handleToggle = async (entry: ScrapbookEntry) => {
    if (busy) return;
    setBusy(true);
    try {
      const nextTripId = entry.tripId === trip.id ? null : trip.id;
      await updateScrapbookEntry(entry.id, { tripId: nextTripId });
      await onUpdated();
    } finally {
      setBusy(false);
    }
  };

  const linkableVisible = visibleEntries.filter((e) => e.tripId === null);

  const handleLinkAllVisible = async () => {
    if (busy || linkableVisible.length === 0) return;
    setBusy(true);
    try {
      await Promise.all(
        linkableVisible.map((e) => updateScrapbookEntry(e.id, { tripId: trip.id }))
      );
      await onUpdated();
    } finally {
      setBusy(false);
    }
  };

  const filterOptions = [
    { id: 'everyday', label: `☕ Unlinked (${unlinkedCount})` },
    { id: trip.id, label: `✓ In Trip (${linkedToTripCount})` },
    { id: 'all', label: `All (${entries.length})` },
  ];

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAwareContainer>
      <Pressable
        style={[
          styles.backdrop,
          { backgroundColor: palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)' },
        ]}
        onPress={onClose}
      >
        <Pressable onPress={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 640, maxHeight: '85%', alignSelf: 'center' }}>
          <GlassSurface variant="modal" borderRadius={22} style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.title, { color: palette.ink }]} numberOfLines={1}>
                Attach Snaps • {trip.emoji} {trip.title}
              </Text>
              <Text style={[styles.sub, { color: palette.sub }]}>
                Tap any photo to link or unlink ({linkedToTripCount} linked)
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              style={[styles.doneBtn, { backgroundColor: palette.accent }]}
            >
              <Text style={[styles.doneText, { color: palette.accentInk }]}>Done</Text>
            </Pressable>
          </View>

          <View
            style={[
              styles.searchBox,
              { backgroundColor: palette.tile, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.searchIcon, { color: palette.muted }]}>🔍</Text>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search snaps by title, place, note..."
              placeholderTextColor={palette.muted}
              style={[styles.searchInput, { color: palette.ink }]}
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} hitSlop={8}>
                <Text style={[styles.clearText, { color: palette.muted }]}>✕</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.filterRow}>
            {filterOptions.map((opt) => {
              const active = snapFilter === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setSnapFilter(opt.id)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active ? palette.accent : palette.tile,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterText,
                      { color: active ? palette.accentInk : palette.sub },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
            {linkableVisible.length > 1 ? (
              <Pressable
                onPress={handleLinkAllVisible}
                style={[
                  styles.filterChip,
                  { backgroundColor: palette.warmSoft },
                ]}
              >
                <Text style={[styles.filterText, { color: palette.warm }]}>
                  + Link {linkableVisible.length}
                </Text>
              </Pressable>
            ) : null}
          </View>

          {visibleEntries.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={[styles.emptyTitle, { color: palette.ink }]}>
                No snaps match this view
              </Text>
              <Text style={[styles.emptySub, { color: palette.sub }]}>
                {entries.length === 0
                  ? 'Add photos in the Memories tab first.'
                  : 'Try switching to All or clearing the search box.'}
              </Text>
            </View>
          ) : (
            <FlatList
              key={`cols_${masonryColumns}`}
              data={visibleEntries}
              keyExtractor={(item) => item.id}
              numColumns={masonryColumns}
              columnWrapperStyle={styles.gridRow}
              contentContainerStyle={styles.gridContent}
              showsVerticalScrollIndicator={false}
              renderItem={({ item }) => {
                const isLinked = item.tripId === trip.id;
                const otherTrip =
                  item.tripId && !isLinked ? tripById[item.tripId] : null;
                return (
                  <Pressable
                    onPress={() => handleToggle(item)}
                    style={[
                      styles.thumbCard,
                      {
                        flexBasis: masonryColumns >= 3 ? '31.5%' : '48.2%',
                        maxWidth: masonryColumns >= 3 ? '32%' : '48.8%',
                        backgroundColor: isLinked ? palette.accentSoft : palette.tile,
                        borderColor: isLinked ? palette.accent : palette.border,
                        borderWidth: isLinked ? 2 : 1,
                      },
                    ]}
                  >
                    <View style={styles.imgWrap}>
                      <Image
                        source={{ uri: item.imageUri }}
                        style={styles.img}
                        resizeMode="cover"
                      />
                      <View
                        style={[
                          styles.checkBadge,
                          {
                            backgroundColor: isLinked
                              ? palette.accent
                              : 'rgba(0,0,0,0.58)',
                            borderColor: isLinked
                              ? palette.accent
                              : 'rgba(255,255,255,0.45)',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.checkIcon,
                            { color: isLinked ? palette.accentInk : '#FFFFFF' },
                          ]}
                        >
                          {isLinked ? '✓' : ''}
                        </Text>
                      </View>
                      {otherTrip ? (
                        <View style={styles.otherBadge}>
                          <Text style={styles.otherBadgeText} numberOfLines={1}>
                            {otherTrip.emoji} {otherTrip.title}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={styles.thumbMeta}>
                      <Text
                        style={[styles.thumbTitle, { color: palette.ink }]}
                        numberOfLines={1}
                      >
                        {item.title}
                      </Text>
                      <Text
                        style={[styles.thumbSub, { color: palette.sub }]}
                        numberOfLines={1}
                      >
                        {item.locationLabel
                          ? `📍 ${item.locationLabel}`
                          : new Date(item.createdAt).toLocaleDateString()}
                      </Text>
                    </View>
                  </Pressable>
                );
              }}
            />
          )}
          </GlassSurface>
        </Pressable>
      </Pressable>
      </KeyboardAwareContainer>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
    padding: 12,
  },
  sheet: {
    width: '100%',
    maxWidth: 640,
    maxHeight: '85%',
    alignSelf: 'center',
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: { fontSize: 15, fontWeight: '800' },
  sub: { fontSize: 11, marginTop: 2 },
  doneBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: RADII.pill, flexShrink: 0 },
  doneText: { fontSize: 12, fontWeight: '800' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
    gap: 8,
  },
  searchIcon: { fontSize: 12 },
  searchInput: { flex: 1, minWidth: 0, fontSize: 13, fontWeight: '600', padding: 0 },
  clearText: { fontSize: 12, fontWeight: '800' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  filterChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: RADII.pill },
  filterText: { fontSize: 11, fontWeight: '800' },
  gridContent: { gap: 10, paddingBottom: 6 },
  gridRow: { gap: 10 },
  thumbCard: {
    flex: 1,
    borderRadius: 14,
    overflow: 'hidden',
  },
  imgWrap: { position: 'relative', width: '100%', aspectRatio: 1.25, backgroundColor: '#1C1917' },
  img: { width: '100%', height: '100%' },
  checkBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkIcon: { fontSize: 12, fontWeight: '900' },
  otherBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    right: 34,
    backgroundColor: 'rgba(0,0,0,0.68)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    alignSelf: 'flex-start',
  },
  otherBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  thumbMeta: { padding: 8, gap: 2 },
  thumbTitle: { fontSize: 12, fontWeight: '800' },
  thumbSub: { fontSize: 10, fontWeight: '600' },
  emptyBox: { paddingVertical: 28, alignItems: 'center', gap: 4 },
  emptyTitle: { fontSize: 14, fontWeight: '800' },
  emptySub: { fontSize: 12, textAlign: 'center' },
});
