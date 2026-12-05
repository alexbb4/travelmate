import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { MarkupOverlay } from '@/components/MarkupCanvas';
import { VoicePlayPill } from '@/components/VoiceAudioBar';
import type { ReminderRecord, ScrapbookEntry, Trip } from '@/db/repository';
import { parseMarkupDocument, type MarkupDocument } from '@/domain/markup';
import { parseScrapbookMediaList } from '@/domain/scrapbookMedia';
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

const TAPE_COLORS = [
  'rgba(251, 191, 36, 0.78)',
  'rgba(52, 211, 153, 0.72)',
  'rgba(96, 165, 250, 0.72)',
  'rgba(251, 113, 133, 0.72)',
];

function MarkedPhoto({
  uri,
  markups,
  height,
  borderRadius = 10,
}: {
  uri: string;
  markups: MarkupDocument;
  height: number;
  borderRadius?: number;
}) {
  const [size, setSize] = useState({ width: 0, height });

  return (
    <View
      style={[styles.photoBox, { height, borderRadius }]}
      onLayout={(e) => {
        const { width, height: h } = e.nativeEvent.layout;
        if (width > 0 && h > 0) setSize({ width, height: h });
      }}
    >
      <Image source={{ uri }} style={styles.photoFill} resizeMode="cover" />
      <MarkupOverlay doc={markups} width={size.width} height={size.height} />
    </View>
  );
}

function getTripTag(entry: ScrapbookEntry, tripNameMap: Record<string, Trip>): string {
  const trip = entry.tripId ? tripNameMap[entry.tripId] : null;
  return trip ? `${trip.emoji} ${trip.title}` : 'Everyday';
}

/** View 1: Tactile Washi-Tape Polaroid Corkboard Masonry */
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
  const [slideIdxByEntry, setSlideIdxByEntry] = useState<Record<string, number>>({});

  const renderCard = (entry: ScrapbookEntry, tall: boolean, colIdx: number, rowIdx: number) => {
    const trip = entry.tripId ? tripNameMap[entry.tripId] : null;
    const reminder = reminderByTarget[entry.id];
    const mediaList = parseScrapbookMediaList(entry);
    const activeSlide = (slideIdxByEntry[entry.id] ?? 0) % mediaList.length;
    const activePhoto = mediaList[activeSlide];
    const photoHeight = isTablet ? (tall ? 204 : 144) : tall ? 164 : 118;
    const cardTilt = colIdx % 2 === 0 ? '-1.2deg' : '1.2deg';
    const tapeTilt = colIdx % 2 === 0 ? '2deg' : '-2.5deg';
    const tapeColor = TAPE_COLORS[(colIdx + rowIdx) % TAPE_COLORS.length];

    return (
      <View key={entry.id} style={styles.polaroidWrap}>
        {mediaList.length > 1 ? (
          <>
            <View
              style={[
                styles.polaroidStackLayer,
                {
                  backgroundColor: palette.card,
                  borderColor: palette.border,
                  transform: [{ rotate: '-4deg' }, { translateX: 2 }, { translateY: 3 }],
                },
              ]}
            />
            <View
              style={[
                styles.polaroidStackLayer,
                {
                  backgroundColor: palette.card,
                  borderColor: palette.border,
                  transform: [{ rotate: '2.5deg' }, { translateX: -1 }, { translateY: 2 }],
                },
              ]}
            />
          </>
        ) : null}

        <Pressable
          onPress={() => onOpenEntry(entry)}
          onLongPress={() => onOpenMenu(entry)}
          style={[
            styles.polaroidCard,
            {
              backgroundColor: palette.card,
              borderColor: palette.border,
              transform: [{ rotate: cardTilt }],
            },
          ]}
        >
          <View
            pointerEvents="none"
            style={[
              styles.washiTape,
              { backgroundColor: tapeColor, transform: [{ rotate: tapeTilt }] },
            ]}
          />

          <View style={styles.cardMediaWrap}>
            <MarkedPhoto
              uri={activePhoto.uri}
              markups={activePhoto.markups}
              height={photoHeight}
              borderRadius={10}
            />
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

            {mediaList.length > 1 || entry.audioUri ? (
              <View style={styles.cardOverlayBottom} pointerEvents="box-none">
                {mediaList.length > 1 ? (
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      setSlideIdxByEntry((prev) => ({
                        ...prev,
                        [entry.id]: (activeSlide + 1) % mediaList.length,
                      }));
                    }}
                    hitSlop={6}
                    style={styles.stackPill}
                  >
                    <Text style={styles.stackPillText}>
                      ❐ {activeSlide + 1}/{mediaList.length} ↻
                    </Text>
                  </Pressable>
                ) : (
                  <View />
                )}
                {entry.audioUri ? (
                  <VoicePlayPill
                    audioUri={entry.audioUri}
                    durationSec={entry.audioDurationSec}
                    variant="pill"
                  />
                ) : null}
              </View>
            ) : null}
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
      </View>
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
                  {col.map((item, rowIdx) =>
                    renderCard(item.entry, item.tall, colIdx, rowIdx)
                  )}
                </View>
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** View 2: Center-Axis Collage Timeline with Fanned Photo Stacks */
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
  const [frontIndexMap, setFrontIndexMap] = useState<Record<string, number>>({});

  const fanCardW = isTablet ? 148 : isCompactPhone ? 96 : 112;
  const fanCardH = isTablet ? 132 : isCompactPhone ? 92 : 104;
  const singleCardW = isTablet ? 260 : isCompactPhone ? 186 : 210;
  const singleCardH = isTablet ? 168 : isCompactPhone ? 124 : 138;
  const fanSpread = isTablet ? 76 : isCompactPhone ? 52 : 60;

  return (
    <View style={styles.centerTimelineWrap}>
      {/* Continuous Vertical Spine Down Center */}
      <View
        pointerEvents="none"
        style={[styles.centerAxisLine, { backgroundColor: palette.border }]}
      />

      {entries.map((entry) => {
        const meta = getDateGroupMeta(entry.createdAt);
        const tripTag = getTripTag(entry, tripNameMap);
        const reminder = reminderByTarget[entry.id];
        const mediaList = parseScrapbookMediaList(entry);
        const count = mediaList.length;
        const chosenFront = (frontIndexMap[entry.id] ?? (count >= 3 ? 1 : 0)) % count;

        const renderCollage = () => {
          if (count === 1) {
            const p = mediaList[0];
            return (
              <Pressable
                onPress={() => onOpenEntry(entry)}
                onLongPress={() => onOpenMenu(entry)}
                style={[
                  styles.fanSingleCard,
                  {
                    width: singleCardW,
                    height: singleCardH,
                    backgroundColor: palette.card,
                    borderColor: palette.border,
                  },
                ]}
              >
                <MarkedPhoto
                  uri={p.uri}
                  markups={p.markups}
                  height={singleCardH - 8}
                  borderRadius={12}
                />
              </Pressable>
            );
          }

          if (count === 2) {
            const slots = [
              { idx: 0, dx: -fanSpread * 0.68, rot: '-6deg' },
              { idx: 1, dx: fanSpread * 0.68, rot: '6deg' },
            ];
            return (
              <View style={[styles.fanStage, { height: fanCardH + 14 }]}>
                {slots.map((slot) => {
                  const p = mediaList[slot.idx];
                  const isFront = chosenFront === slot.idx;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => {
                        if (isFront) {
                          onOpenEntry(entry);
                        } else {
                          setFrontIndexMap((prev) => ({
                            ...prev,
                            [entry.id]: slot.idx,
                          }));
                        }
                      }}
                      onLongPress={() => onOpenMenu(entry)}
                      style={[
                        styles.fanCard,
                        {
                          width: fanCardW,
                          height: fanCardH,
                          backgroundColor: palette.card,
                          borderColor: isFront ? palette.accent : palette.border,
                          zIndex: isFront ? 20 : 10,
                          transform: [
                            { translateX: slot.dx },
                            { rotate: slot.rot },
                            { scale: isFront ? 1.05 : 0.96 },
                          ],
                        },
                      ]}
                    >
                      <Image
                        source={{ uri: p.uri }}
                        style={styles.fanPhoto}
                        resizeMode="cover"
                      />
                    </Pressable>
                  );
                })}
              </View>
            );
          }

          // 3 or more photos fanned across center dot
          const displayIndices = [0, 1, 2];
          const slotDefs = [
            { dx: -fanSpread, rot: '-7deg' },
            { dx: 0, rot: '0deg' },
            { dx: fanSpread, rot: '7deg' },
          ];
          const extraCount = count - 3;

          return (
            <View style={[styles.fanStage, { height: fanCardH + 16 }]}>
              {displayIndices.map((photoIdx, slotIdx) => {
                const p = mediaList[photoIdx];
                const isFront = chosenFront === photoIdx;
                const def = slotDefs[slotIdx];
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => {
                      if (isFront) {
                        onOpenEntry(entry);
                      } else {
                        setFrontIndexMap((prev) => ({
                          ...prev,
                          [entry.id]: photoIdx,
                        }));
                      }
                    }}
                    onLongPress={() => onOpenMenu(entry)}
                    style={[
                      styles.fanCard,
                      {
                        width: fanCardW,
                        height: fanCardH,
                        backgroundColor: palette.card,
                        borderColor: isFront ? palette.accent : palette.border,
                        zIndex: isFront ? 25 : 10 + slotIdx,
                        transform: [
                          { translateX: def.dx },
                          { rotate: def.rot },
                          { scale: isFront ? 1.06 : 0.94 },
                        ],
                      },
                    ]}
                  >
                    <Image
                      source={{ uri: p.uri }}
                      style={styles.fanPhoto}
                      resizeMode="cover"
                    />
                    {slotIdx === 2 && extraCount > 0 ? (
                      <View style={styles.extraCornerBadge}>
                        <Text style={styles.extraCornerText}>+{extraCount}</Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          );
        };

        return (
          <View key={entry.id} style={styles.centerNodeBlock}>
            {/* Center Node Dot + Date Pill */}
            <View
              style={[
                styles.nodePill,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <View style={[styles.nodeDot, { backgroundColor: palette.accent }]} />
              <Text style={[styles.nodeDateText, { color: palette.ink }]}>
                {meta.dayNum} {meta.monthShort}
              </Text>
              {count > 1 ? (
                <Text style={[styles.nodeCountText, { color: palette.accent }]}>
                  • ❐ {count}
                </Text>
              ) : null}
            </View>

            {/* Fanned Photo Collage Centered on Spine */}
            {renderCollage()}

            {/* Compact Info Card Directly Below Collage */}
            <Pressable
              onPress={() => onOpenEntry(entry)}
              onLongPress={() => onOpenMenu(entry)}
              style={[
                styles.nodeInfoCard,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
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
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    onOpenMenu(entry);
                  }}
                  hitSlop={8}
                  style={[styles.inlineDotsBtn, { backgroundColor: palette.tile }]}
                >
                  <Text style={[styles.inlineDotsText, { color: palette.ink }]}>•••</Text>
                </Pressable>
              </View>

              {entry.caption ? (
                <Text style={[styles.cardCaption, { color: palette.sub }]} numberOfLines={2}>
                  {entry.caption}
                </Text>
              ) : null}

              {entry.audioUri ? (
                <VoicePlayPill
                  audioUri={entry.audioUri}
                  durationSec={entry.audioDurationSec}
                  variant="bar"
                />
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
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

/** View 3: 35mm Darkroom Film Contact Sheet */
export function MosaicGridView({
  entries,
  reminderByTarget,
  onOpenEntry,
  onOpenMenu,
}: SharedViewProps) {
  const { width, horizontalPadding, mosaicColumns, galleryMaxWidth } = useResponsive();
  const sheetPad = 10;
  const fallbackWidth = Math.min(width, galleryMaxWidth) - horizontalPadding * 2 - sheetPad * 2;
  const [containerWidth, setContainerWidth] = useState(Math.max(220, fallbackWidth));

  const gap = 8;
  const effectiveWidth =
    containerWidth > 0 ? containerWidth : Math.max(220, fallbackWidth);
  const tileSize = Math.floor((effectiveWidth - gap * (mosaicColumns - 1)) / mosaicColumns);

  const sprocketSlots = Array.from({ length: mosaicColumns >= 4 ? 10 : 7 });

  return (
    <View style={styles.filmSheet}>
      {/* Top Sprocket Rail */}
      <View style={styles.filmRailRow}>
        <Text style={styles.filmLabel}>TRAVELMATE 35MM ROLL</Text>
        <View style={styles.sprocketRow}>
          {sprocketSlots.map((_, idx) => (
            <View key={`top_sp_${idx}`} style={styles.sprocketHole} />
          ))}
        </View>
      </View>

      <View
        style={[styles.mosaicGrid, { gap }]}
        onLayout={(e) => {
          const w = Math.floor(e.nativeEvent.layout.width);
          if (w > 0 && w !== containerWidth) {
            setContainerWidth(w);
          }
        }}
      >
        {entries.map((entry, idx) => {
          const mediaList = parseScrapbookMediaList(entry);
          const hasMarkup = mediaList.some(
            (m) => m.markups.strokes.length > 0 || m.markups.pins.length > 0
          );
          const hasReminder = Boolean(reminderByTarget[entry.id]);
          const meta = getDateGroupMeta(entry.createdAt);
          const frameCode = `${String(idx + 1).padStart(2, '0')}A`;

          return (
            <View
              key={entry.id}
              style={{ width: tileSize, height: tileSize, position: 'relative' }}
            >
              {mediaList.length > 1 ? (
                <View style={styles.filmStackShadow} />
              ) : null}

              <Pressable
                onPress={() => onOpenEntry(entry)}
                onLongPress={() => onOpenMenu(entry)}
                style={[styles.filmFrame, { width: tileSize, height: tileSize }]}
              >
                <Image
                  source={{ uri: entry.imageUri }}
                  style={styles.photoFill}
                  resizeMode="cover"
                />

                {/* Top Frame Number + Multi-Photo Badge */}
                <View style={styles.filmTopBar}>
                  <Text style={styles.filmFrameCode}>{frameCode}</Text>
                  {mediaList.length > 1 ? (
                    <View style={styles.filmMultiBadge}>
                      <Text style={styles.filmMultiText}>❐{mediaList.length}</Text>
                    </View>
                  ) : null}
                </View>

                {/* Bottom Date & Icons */}
                <View style={styles.mosaicOverlay}>
                  <Text style={styles.mosaicDate} numberOfLines={1}>
                    {meta.dayNum} {meta.monthShort}
                  </Text>
                  <View style={styles.mosaicIcons}>
                    {entry.audioUri ? (
                      <VoicePlayPill
                        audioUri={entry.audioUri}
                        durationSec={entry.audioDurationSec}
                        variant="mini"
                      />
                    ) : null}
                    {hasMarkup ? <Text style={styles.mosaicMiniIcon}>✏️</Text> : null}
                    {hasReminder ? <Text style={styles.mosaicMiniIcon}>⏰</Text> : null}
                  </View>
                </View>
              </Pressable>
            </View>
          );
        })}
      </View>

      {/* Bottom Sprocket Rail */}
      <View style={styles.filmRailRow}>
        <View style={styles.sprocketRow}>
          {sprocketSlots.map((_, idx) => (
            <View key={`bot_sp_${idx}`} style={styles.sprocketHole} />
          ))}
        </View>
        <Text style={styles.filmMeta}>
          {entries.length} {entries.length === 1 ? 'FRAME' : 'FRAMES'}
        </Text>
      </View>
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
  masonryCols: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  masonryCol: { flex: 1, minWidth: 0, gap: 16, paddingTop: 6 },
  polaroidWrap: { position: 'relative' },
  polaroidStackLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 16,
    borderWidth: 1,
  },
  polaroidCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 6,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  washiTape: {
    position: 'absolute',
    top: -6,
    alignSelf: 'center',
    width: 44,
    height: 12,
    borderRadius: 2,
    zIndex: 10,
  },
  cardMediaWrap: { position: 'relative' },
  cardOverlayTop: {
    position: 'absolute',
    top: 6,
    left: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  cardOverlayBottom: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  tagBadge: {
    flexShrink: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  tagBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  stackPill: {
    backgroundColor: 'rgba(0,0,0,0.75)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  stackPillText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  menuBtn: {
    flexShrink: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0,0,0,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuDots: { color: '#FFFFFF', fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  masonryBody: { paddingHorizontal: 4, paddingTop: 8, paddingBottom: 4, gap: 3 },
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

  // View 2: Center-Axis Collage Timeline
  centerTimelineWrap: {
    position: 'relative',
    paddingVertical: 6,
    gap: 24,
  },
  centerAxisLine: {
    position: 'absolute',
    left: '50%',
    top: 0,
    bottom: 0,
    width: 2,
    marginLeft: -1,
    borderRadius: 1,
  },
  centerNodeBlock: {
    alignItems: 'center',
    gap: 10,
  },
  nodePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
    zIndex: 30,
  },
  nodeDot: { width: 8, height: 8, borderRadius: 4 },
  nodeDateText: { fontSize: 11, fontWeight: '900' },
  nodeCountText: { fontSize: 11, fontWeight: '800' },
  fanSingleCard: {
    borderRadius: 16,
    borderWidth: 2,
    padding: 4,
    zIndex: 20,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  fanStage: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  fanCard: {
    position: 'absolute',
    borderRadius: 14,
    borderWidth: 2,
    padding: 3,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  fanPhoto: {
    width: '100%',
    height: '100%',
    borderRadius: 10,
  },
  extraCornerBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(0,0,0,0.78)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.pill,
  },
  extraCornerText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  nodeInfoCard: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 6,
    zIndex: 20,
  },
  tripChipText: { fontSize: 11, fontWeight: '800', flexShrink: 1 },
  inlineDotsBtn: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  inlineDotsText: { fontSize: 10, fontWeight: '900' },
  spineMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  reminderBadge: { fontSize: 11, fontWeight: '800' },

  // View 3: 35mm Film Contact Sheet
  filmSheet: {
    backgroundColor: '#09090B',
    borderRadius: 18,
    padding: 10,
    gap: 10,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  filmRailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 2,
  },
  filmLabel: {
    color: '#FBBF24',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  filmMeta: {
    color: '#A1A1AA',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  sprocketRow: { flexDirection: 'row', gap: 6 },
  sprocketHole: {
    width: 12,
    height: 7,
    borderRadius: 2,
    backgroundColor: '#27272A',
  },
  mosaicGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  filmStackShadow: {
    position: 'absolute',
    top: 2,
    left: 2,
    right: -2,
    bottom: -2,
    borderRadius: 10,
    backgroundColor: '#3F3F46',
    transform: [{ rotate: '3deg' }],
  },
  filmFrame: {
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#3F3F46',
    overflow: 'hidden',
    backgroundColor: '#18181B',
  },
  filmTopBar: {
    position: 'absolute',
    top: 4,
    left: 5,
    right: 5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  filmFrameCode: {
    color: '#FCD34D',
    fontSize: 9,
    fontWeight: '900',
    backgroundColor: 'rgba(0,0,0,0.68)',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
  },
  filmMultiBadge: {
    backgroundColor: 'rgba(0,0,0,0.75)',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 6,
  },
  filmMultiText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900' },
  mosaicOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 6,
    paddingVertical: 4,
    backgroundColor: 'rgba(0,0,0,0.62)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  mosaicDate: { color: '#FFFFFF', fontSize: 9, fontWeight: '800' },
  mosaicIcons: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  mosaicMiniIcon: { fontSize: 10 },
});
