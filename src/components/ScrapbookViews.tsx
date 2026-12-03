import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { MarkupOverlay } from '@/components/MarkupCanvas';
import type { ReminderRecord, ScrapbookEntry, Trip } from '@/db/repository';
import { parseMarkupDocument } from '@/domain/markup';
import {
  distributeMasonryColumns,
  getDateGroupMeta,
  groupEntriesByDate,
} from '@/domain/scrapbookTimeline';
import { useAppTheme } from '@/theme/ThemeProvider';
import { useResponsive } from '@/theme/responsive';
import { RADII } from '@/theme/tokens';

interface SharedViewProps {
  entries: ScrapbookEntry[];
  tripNameMap: Record<string, Trip>;
  reminderByTarget: Record<string, ReminderRecord>;
  onOpenEntry: (entry: ScrapbookEntry) => void;
  onOpenMenu: (entry: ScrapbookEntry) => void;
  onQuickLinkTrip?: (entry: ScrapbookEntry) => void;
}

function MarkedPhoto({
  entry,
  height,
  borderRadius = RADII.tile,
}: {
  entry: ScrapbookEntry;
  height: number;
  borderRadius?: number;
}) {
  const [size, setSize] = useState({ width: 0, height });
  const doc = parseMarkupDocument(entry.markupsJson);

  return (
    <View
      style={[styles.photoBox, { height, borderRadius }]}
      onLayout={(e) => {
        const { width, height: h } = e.nativeEvent.layout;
        if (width > 0 && h > 0) setSize({ width, height: h });
      }}
    >
      <Image source={{ uri: entry.imageUri }} style={styles.photoFill} resizeMode="cover" />
      <MarkupOverlay doc={doc} width={size.width} height={size.height} />
    </View>
  );
}

function getTripTag(entry: ScrapbookEntry, tripNameMap: Record<string, Trip>): string {
  const trip = entry.tripId ? tripNameMap[entry.tripId] : null;
  return trip ? `${trip.emoji} ${trip.title}` : 'Everyday';
}

export function MasonryTimelineView({
  entries,
  tripNameMap,
  reminderByTarget,
  onOpenEntry,
  onOpenMenu,
  onQuickLinkTrip,
}: SharedViewProps) {
  const { palette } = useAppTheme();
  const { masonryColumns, isTablet } = useResponsive();
  const groups = groupEntriesByDate(entries);

  const renderCard = (entry: ScrapbookEntry, tall: boolean) => {
    const trip = entry.tripId ? tripNameMap[entry.tripId] : null;
    const reminder = reminderByTarget[entry.id];
    const photoHeight = isTablet ? (tall ? 210 : 148) : tall ? 172 : 122;

    return (
      <Pressable
        key={entry.id}
        onPress={() => onOpenEntry(entry)}
        onLongPress={() => onOpenMenu(entry)}
        style={[
          styles.masonryCard,
          { backgroundColor: palette.card, borderColor: palette.border },
        ]}
      >
        <View style={styles.cardMediaWrap}>
          <MarkedPhoto entry={entry} height={photoHeight} borderRadius={0} />
          <View style={styles.cardOverlayTop} pointerEvents="box-none">
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onQuickLinkTrip?.(entry);
              }}
              hitSlop={6}
              style={styles.tagBadge}
            >
              <Text style={styles.tagBadgeText} numberOfLines={1}>
                {trip ? `${trip.emoji} ${trip.title} ▾` : 'Everyday ▾'}
              </Text>
            </Pressable>
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onOpenMenu(entry);
              }}
              hitSlop={8}
              style={styles.menuBtn}
            >
              <Text style={styles.menuDots}>•••</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.masonryBody}>
          <View style={styles.titleRow}>
            <Text style={[styles.cardTitle, { color: palette.ink }]} numberOfLines={1}>
              {entry.title}
            </Text>
            {reminder ? (
              <Text style={[styles.reminderIcon, { color: palette.warm }]}>⏰</Text>
            ) : null}
          </View>
          {entry.caption ? (
            <Text style={[styles.cardCaption, { color: palette.sub }]} numberOfLines={2}>
              {entry.caption}
            </Text>
          ) : null}
          {entry.locationLabel ? (
            <Text style={[styles.locationText, { color: palette.muted }]} numberOfLines={1}>
              📍 {entry.locationLabel}
            </Text>
          ) : null}
        </View>
      </Pressable>
    );
  };

  return (
    <View style={styles.groupList}>
      {groups.map((group) => {
        const columns = distributeMasonryColumns(group.items, masonryColumns);
        return (
          <View key={group.key} style={styles.groupBlock}>
            <View style={styles.groupHeader}>
              <Text style={[styles.groupLabel, { color: palette.muted }]}>
                {group.label.toUpperCase()}
              </Text>
              <Text style={[styles.groupCount, { color: palette.muted }]}>
                {group.items.length}
              </Text>
            </View>
            <View style={styles.masonryCols}>
              {columns.map((col, colIdx) => (
                <View key={`${group.key}_col_${colIdx}`} style={styles.masonryCol}>
                  {col.map((item) => renderCard(item.entry, item.tall))}
                </View>
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function VerticalSpineView({
  entries,
  tripNameMap,
  reminderByTarget,
  onOpenEntry,
  onOpenMenu,
  onQuickLinkTrip,
}: SharedViewProps) {
  const { palette } = useAppTheme();
  const { isCompactPhone, isTablet } = useResponsive();
  const photoHeight = isTablet ? 230 : isCompactPhone ? 150 : 176;

  return (
    <View style={styles.spineList}>
      {entries.map((entry, idx) => {
        const meta = getDateGroupMeta(entry.createdAt);
        const tripTag = getTripTag(entry, tripNameMap);
        const reminder = reminderByTarget[entry.id];
        const isLast = idx === entries.length - 1;

        return (
          <View key={entry.id} style={styles.spineRow}>
            <View style={[styles.spineRail, isCompactPhone && { width: 32 }]}>
              <Text style={[styles.spineDay, { color: palette.ink }]}>{meta.dayNum}</Text>
              <Text style={[styles.spineMonth, { color: palette.muted }]}>
                {meta.monthShort}
              </Text>
              {!isLast ? (
                <View style={[styles.spineLine, { backgroundColor: palette.border }]} />
              ) : null}
            </View>

            <Pressable
              onPress={() => onOpenEntry(entry)}
              onLongPress={() => onOpenMenu(entry)}
              style={[
                styles.spineCard,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <View style={styles.cardMediaWrap}>
                <MarkedPhoto entry={entry} height={photoHeight} borderRadius={0} />
                <View style={styles.cardOverlayTopRight} pointerEvents="box-none">
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      onOpenMenu(entry);
                    }}
                    hitSlop={8}
                    style={styles.menuBtn}
                  >
                    <Text style={styles.menuDots}>•••</Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.spineBody}>
                <View style={styles.titleRow}>
                  <Text style={[styles.cardTitle, { color: palette.ink }]} numberOfLines={1}>
                    {entry.title}
                  </Text>
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      onQuickLinkTrip?.(entry);
                    }}
                    hitSlop={6}
                  >
                    <Text
                      style={[styles.tripChipText, { color: palette.accent }]}
                      numberOfLines={1}
                    >
                      {tripTag} ▾
                    </Text>
                  </Pressable>
                </View>
                {entry.caption ? (
                  <Text style={[styles.cardCaption, { color: palette.sub }]} numberOfLines={2}>
                    {entry.caption}
                  </Text>
                ) : null}
                {entry.locationLabel || reminder ? (
                  <View style={styles.spineMetaRow}>
                    <Text
                      style={[styles.locationText, { color: palette.muted, flexShrink: 1 }]}
                      numberOfLines={1}
                    >
                      {entry.locationLabel ? `📍 ${entry.locationLabel}` : ''}
                    </Text>
                    {reminder ? (
                      <Text style={[styles.reminderBadge, { color: palette.warm }]}>
                        ⏰ {new Date(reminder.triggerAt).toLocaleDateString()}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

export function MosaicGridView({
  entries,
  reminderByTarget,
  onOpenEntry,
  onOpenMenu,
}: SharedViewProps) {
  const { palette } = useAppTheme();
  const { width, horizontalPadding, mosaicColumns, galleryMaxWidth } = useResponsive();
  const fallbackWidth = Math.min(width, galleryMaxWidth) - horizontalPadding * 2;
  const [containerWidth, setContainerWidth] = useState(Math.max(240, fallbackWidth));

  const gap = 6;
  const effectiveWidth = containerWidth > 0 ? containerWidth : Math.max(240, fallbackWidth);
  const tileSize = Math.floor((effectiveWidth - gap * (mosaicColumns - 1)) / mosaicColumns);

  return (
    <View
      style={[styles.mosaicGrid, { gap }]}
      onLayout={(e) => {
        const w = Math.floor(e.nativeEvent.layout.width);
        if (w > 0 && w !== containerWidth) {
          setContainerWidth(w);
        }
      }}
    >
      {entries.map((entry) => {
        const doc = parseMarkupDocument(entry.markupsJson);
        const hasMarkup = doc.strokes.length > 0 || doc.pins.length > 0;
        const hasReminder = Boolean(reminderByTarget[entry.id]);
        const meta = getDateGroupMeta(entry.createdAt);

        return (
          <Pressable
            key={entry.id}
            onPress={() => onOpenEntry(entry)}
            onLongPress={() => onOpenMenu(entry)}
            style={[
              styles.mosaicTile,
              {
                width: tileSize,
                height: tileSize,
                backgroundColor: palette.card,
                borderColor: palette.border,
              },
            ]}
          >
            <Image source={{ uri: entry.imageUri }} style={styles.photoFill} resizeMode="cover" />
            <View style={styles.mosaicOverlay}>
              <Text style={styles.mosaicDate} numberOfLines={1}>
                {meta.dayNum} {meta.monthShort}
              </Text>
              <View style={styles.mosaicIcons}>
                {hasMarkup ? <Text style={styles.mosaicMiniIcon}>✏️</Text> : null}
                {hasReminder ? <Text style={styles.mosaicMiniIcon}>⏰</Text> : null}
              </View>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  photoBox: {
    width: '100%',
    overflow: 'hidden',
    backgroundColor: '#1C1917',
  },
  photoFill: { width: '100%', height: '100%' },
  groupList: { gap: 18 },
  groupBlock: { gap: 10 },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  groupLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  groupCount: { fontSize: 11, fontWeight: '700' },
  masonryCols: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  masonryCol: { flex: 1, minWidth: 0, gap: 10 },
  masonryCard: {
    borderRadius: RADII.card - 4,
    borderWidth: 1,
    overflow: 'hidden',
  },
  cardMediaWrap: { position: 'relative' },
  cardOverlayTop: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  cardOverlayTopRight: {
    position: 'absolute',
    top: 8,
    right: 8,
  },
  tagBadge: {
    flexShrink: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  tagBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  menuBtn: {
    flexShrink: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.58)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuDots: { color: '#FFFFFF', fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  masonryBody: { padding: 10, gap: 3 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  cardTitle: { fontSize: 13, fontWeight: '800', flex: 1, minWidth: 0 },
  reminderIcon: { fontSize: 11, fontWeight: '800' },
  cardCaption: { fontSize: 11, lineHeight: 15 },
  locationText: { fontSize: 10, fontWeight: '600', marginTop: 1 },
  spineList: { gap: 14 },
  spineRow: { flexDirection: 'row', gap: 10, alignItems: 'stretch' },
  spineRail: { width: 38, alignItems: 'center', paddingTop: 4 },
  spineDay: { fontSize: 15, fontWeight: '900', lineHeight: 17 },
  spineMonth: { fontSize: 10, fontWeight: '800' },
  spineLine: { width: 2, flex: 1, marginTop: 6, borderRadius: 1 },
  spineCard: {
    flex: 1,
    minWidth: 0,
    borderRadius: RADII.card - 2,
    borderWidth: 1,
    overflow: 'hidden',
  },
  spineBody: { padding: 12, gap: 4 },
  tripChipText: { fontSize: 11, fontWeight: '800', maxWidth: '45%' },
  spineMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  reminderBadge: { fontSize: 11, fontWeight: '800' },
  mosaicGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  mosaicTile: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    backgroundColor: '#1C1917',
  },
  mosaicOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 6,
    paddingVertical: 4,
    backgroundColor: 'rgba(0,0,0,0.48)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  mosaicDate: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  mosaicIcons: { flexDirection: 'row', gap: 3 },
  mosaicMiniIcon: { fontSize: 10 },
});
