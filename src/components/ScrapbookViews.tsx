import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { MarkupOverlay } from '@/components/MarkupCanvas';
import { VoicePlayPill } from '@/components/VoiceAudioBar';
import type { ReminderRecord, ScrapbookEntry, Trip } from '@/db/repository';
import { parseMarkupDocument, type MarkupDocument } from '@/domain/markup';
import { parseScrapbookMediaList } from '@/domain/scrapbookMedia';
import { VIBE_TAGS } from '@/domain/tripInsights';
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

const SCENIC_GRADIENTS = [
  { skyTop: '#F59E0B', skyBottom: '#F43F5E', hillBack: '#7C2D12', hillFront: '#451A03', sun: '#FEF08A' },
  { skyTop: '#0EA5E9', skyBottom: '#34D399', hillBack: '#065F46', hillFront: '#064E3B', sun: '#E0F2FE' },
  { skyTop: '#6366F1', skyBottom: '#EC4899', hillBack: '#312E81', hillFront: '#1E1B4B', sun: '#FDE68A' },
  { skyTop: '#0284C7', skyBottom: '#F59E0B', hillBack: '#0F766E', hillFront: '#134E4A', sun: '#FEF3C7' },
];

function ScenicFallback({ uri, borderRadius }: { uri: string; borderRadius: number }) {
  let hash = 0;
  for (let i = 0; i < uri.length; i++) {
    hash = (hash * 31 + uri.charCodeAt(i)) | 0;
  }
  const palette = SCENIC_GRADIENTS[Math.abs(hash) % SCENIC_GRADIENTS.length];
  const gradId = `sc_${Math.abs(hash) % 997}`;

  return (
    <View style={[StyleSheet.absoluteFill, { borderRadius, overflow: 'hidden' }]}>
      <Svg width="100%" height="100%" viewBox="0 0 200 160" preserveAspectRatio="xMidYMid slice">
        <Defs>
          <LinearGradient id={gradId} x1="0" y1="0" x2="0.4" y2="1">
            <Stop offset="0" stopColor={palette.skyTop} />
            <Stop offset="1" stopColor={palette.skyBottom} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="200" height="160" fill={`url(#${gradId})`} />
        <Circle cx="145" cy="48" r="22" fill={palette.sun} opacity={0.85} />
        <Path
          d="M0 115 Q50 72 105 102 T200 92 L200 160 L0 160 Z"
          fill={palette.hillBack}
          opacity={0.75}
        />
        <Path
          d="M0 132 Q65 96 135 122 T200 118 L200 160 L0 160 Z"
          fill={palette.hillFront}
        />
      </Svg>
    </View>
  );
}

function SafePhotoImage({
  uri,
  style,
  borderRadius = 0,
}: {
  uri: string;
  style: React.ComponentProps<typeof Image>['style'];
  borderRadius?: number;
}) {
  const [failed, setFailed] = useState(false);
  if (failed || !uri) {
    return <ScenicFallback uri={uri || 'fallback'} borderRadius={borderRadius} />;
  }
  return (
    <Image
      source={{ uri }}
      style={style}
      resizeMode="cover"
      onError={() => setFailed(true)}
    />
  );
}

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
      style={[
        styles.photoBox,
        {
          height,
          borderRadius,
          backgroundColor: '#1E293B',
        },
      ]}
      onLayout={(e) => {
        const { width, height: h } = e.nativeEvent.layout;
        if (width > 0 && h > 0) setSize({ width, height: h });
      }}
    >
      <SafePhotoImage uri={uri} style={styles.photoFill} borderRadius={borderRadius} />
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
  const { palette, themeSpec } = useAppTheme();
  const isLiquid = Boolean(themeSpec.surface.liquidGlass);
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
              borderColor: isLiquid ? palette.glassBorder : palette.border,
              borderTopColor: isLiquid ? palette.glassHighlight : palette.border,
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
              borderRadius={12}
            />
            <View style={styles.cardOverlayTop} pointerEvents="box-none">
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  onQuickLinkTrip?.(entry);
                }}
                hitSlop={6}
                style={[
                  styles.tagBadge,
                  isLiquid && {
                    backgroundColor: 'rgba(15, 23, 42, 0.44)',
                    borderWidth: 1,
                    borderColor: 'rgba(255, 255, 255, 0.24)',
                  },
                ]}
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
                {entry.isFavorite ? '★ ' : ''}
                {entry.vibeTag
                  ? `${VIBE_TAGS.find((v) => v.id === entry.vibeTag)?.emoji ?? ''} `
                  : ''}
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
  const { palette, themeSpec } = useAppTheme();
  const isLiquid = Boolean(themeSpec.surface.liquidGlass);
  const { isCompactPhone, isTablet } = useResponsive();
  const [frontIndexMap, setFrontIndexMap] = useState<Record<string, number>>({});

  const fanCardW = isTablet ? 148 : isCompactPhone ? 96 : 112;
  const fanCardH = isTablet ? 132 : isCompactPhone ? 92 : 104;
  const singleCardW = isTablet ? 260 : isCompactPhone ? 186 : 210;
  const singleCardH = isTablet ? 168 : isCompactPhone ? 124 : 138;
  const fanSpread = isTablet ? 76 : isCompactPhone ? 52 : 60;

  const groups = groupEntriesByDate(entries);

  if (isLiquid) {
    return (
      <View style={styles.leftTimelineWrap}>
        <View
          pointerEvents="none"
          style={[styles.leftAxisLine, { backgroundColor: palette.border }]}
        />

        {groups.map((group) => (
          <View key={group.key} style={styles.leftDaySection}>
            <View style={styles.leftDayHeader}>
              <View style={[styles.leftNodeDot, { backgroundColor: palette.accent }]} />
              <Text style={[styles.leftDayDate, { color: palette.ink }]}>
                {group.label.toUpperCase()}
              </Text>
              <Text style={[styles.leftDayCount, { color: palette.sub }]}>
                • {group.items.length} {group.items.length === 1 ? 'snap' : 'snaps'}
              </Text>
            </View>

            <View style={styles.leftCardsCol}>
              {group.items.map((entry) => {
                const timeStr = new Date(entry.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                });
                const tripTag = getTripTag(entry, tripNameMap);
                const reminder = reminderByTarget[entry.id];
                const mediaList = parseScrapbookMediaList(entry);
                const count = mediaList.length;
                const cover = mediaList[0];

                return (
                  <Pressable
                    key={entry.id}
                    onPress={() => onOpenEntry(entry)}
                    onLongPress={() => onOpenMenu(entry)}
                    style={[
                      styles.heroTimelineCard,
                      {
                        height: isTablet ? 186 : 154,
                        borderColor: palette.glassBorder,
                      },
                    ]}
                  >
                    <SafePhotoImage
                      uri={cover.uri}
                      style={styles.photoFill}
                      borderRadius={16}
                    />
                    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                      <Svg width="100%" height="100%" preserveAspectRatio="none">
                        <Defs>
                          <LinearGradient id={`tlScrim_${entry.id}`} x1="0" y1="0" x2="0" y2="1">
                            <Stop offset="0" stopColor="#000000" stopOpacity="0.18" />
                            <Stop offset="0.45" stopColor="#000000" stopOpacity="0.45" />
                            <Stop offset="1" stopColor="#000000" stopOpacity="0.88" />
                          </LinearGradient>
                        </Defs>
                        <Rect
                          x="0"
                          y="0"
                          width="100%"
                          height="100%"
                          fill={`url(#tlScrim_${entry.id})`}
                        />
                      </Svg>
                    </View>

                    {/* Top-right Multi-Photo & Menu */}
                    <View style={styles.heroTopRow} pointerEvents="box-none">
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        {count > 1 ? (
                          <View style={styles.heroGlassChip}>
                            <Text style={styles.heroChipText}>❐ {count}</Text>
                          </View>
                        ) : null}
                        {entry.audioUri ? (
                          <VoicePlayPill
                            audioUri={entry.audioUri}
                            durationSec={entry.audioDurationSec}
                            variant="pill"
                          />
                        ) : null}
                      </View>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          onOpenMenu(entry);
                        }}
                        hitSlop={8}
                        style={styles.heroMenuBtn}
                      >
                        <Text style={styles.menuDots}>•••</Text>
                      </Pressable>
                    </View>

                    {/* Overlay Info */}
                    <View style={styles.heroOverlayBottom}>
                      <Text style={styles.heroTitle} numberOfLines={1}>
                        {entry.isFavorite ? '★ ' : ''}
                        {entry.title}
                      </Text>
                      <Text style={styles.heroTime}>{timeStr}</Text>
                      <View style={styles.heroMetaRow}>
                        {entry.locationLabel ? (
                          <Text style={styles.heroLocText} numberOfLines={1}>
                            📍 {entry.locationLabel}
                          </Text>
                        ) : null}
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            onQuickLinkTrip?.(entry);
                          }}
                          hitSlop={6}
                          style={styles.heroGlassChip}
                        >
                          <Text style={styles.heroChipText} numberOfLines={1}>
                            {tripTag} ▾
                          </Text>
                        </Pressable>
                        {reminder ? (
                          <Text style={styles.heroReminderText}>⏰</Text>
                        ) : null}
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={styles.centerTimelineWrap}>
      {/* Continuous Vertical Spine Down Center */}
      <View
        pointerEvents="none"
        style={[styles.centerAxisLine, { backgroundColor: palette.border }]}
      />

      {groups.map((group) => (
        <View key={group.key} style={styles.dayGroupSection}>
          {/* Single Day Header Pill Per Day */}
          <View
            style={[
              styles.nodePill,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <View style={[styles.nodeDot, { backgroundColor: palette.accent }]} />
            <Text style={[styles.nodeDateText, { color: palette.ink }]}>
              {group.label}
            </Text>
            <Text style={[styles.nodeCountText, { color: palette.sub }]}>
              • {group.items.length} {group.items.length === 1 ? 'snap' : 'snaps'}
            </Text>
          </View>

          {group.items.map((entry) => {
            const timeStr = new Date(entry.createdAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });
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
                      <SafePhotoImage uri={p.uri} style={styles.fanPhoto} borderRadius={12} />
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
                    <SafePhotoImage uri={p.uri} style={styles.fanPhoto} borderRadius={12} />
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
            {/* Time Pill on Spine (Day Header is shown once above group) */}
            <View
              style={[
                styles.timeBadgePill,
                { backgroundColor: palette.tile, borderColor: palette.border },
              ]}
            >
              <Text style={[styles.timeBadgeText, { color: palette.sub }]}>
                {timeStr}
                {count > 1 ? ` • ❐ ${count}` : ''}
              </Text>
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
                  {entry.isFavorite ? '★ ' : ''}
                  {entry.vibeTag
                    ? `${VIBE_TAGS.find((v) => v.id === entry.vibeTag)?.emoji ?? ''} `
                    : ''}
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
      ))}
    </View>
  );
}

/** View 3: Theme-aware Vertical Memory Roll Filmstrips */
export function MosaicGridView({
  entries,
  reminderByTarget,
  onOpenEntry,
  onOpenMenu,
}: SharedViewProps) {
  const { palette } = useAppTheme();
  const { mosaicColumns } = useResponsive();
  const isDark = palette.mode === 'dark';

  const columns = Array.from(
    { length: mosaicColumns },
    () => [] as { entry: ScrapbookEntry; seqIndex: number }[]
  );
  entries.forEach((entry, idx) => {
    columns[idx % mosaicColumns].push({ entry, seqIndex: idx });
  });

  const stripBg = isDark ? '#111318' : '#FFFFFF';
  const stripBorder = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.09)';
  const sprocketBg = isDark ? '#252932' : '#0F172A';
  const rebateText = isDark ? '#94A3B8' : '#475569';
  const dividerColor = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.06)';
  const sprocketHoles = [0, 1, 2, 3];

  return (
    <View style={styles.rollContainer}>
      <View style={styles.rollHeaderRow}>
        <Text style={[styles.filmLabel, { color: palette.muted }]}>
          MEMORY ROLL • {entries.length} {entries.length === 1 ? 'FRAME' : 'FRAMES'}
        </Text>
      </View>

      <View style={styles.rollColumns}>
        {columns.map((colItems, colIdx) => (
          <View
            key={`roll_col_${colIdx}`}
            style={[
              styles.filmStripColumn,
              {
                backgroundColor: stripBg,
                borderColor: stripBorder,
              },
            ]}
          >
            {colItems.map(({ entry, seqIndex }, itemIdx) => {
              const mediaList = parseScrapbookMediaList(entry);
              const hasMarkup = mediaList.some(
                (m) => m.markups.strokes.length > 0 || m.markups.pins.length > 0
              );
              const hasReminder = Boolean(reminderByTarget[entry.id]);
              const meta = getDateGroupMeta(entry.createdAt);
              const frameCode = `${String(seqIndex + 1).padStart(2, '0')}A`;

              return (
                <Pressable
                  key={entry.id}
                  onPress={() => onOpenEntry(entry)}
                  onLongPress={() => onOpenMenu(entry)}
                  style={[
                    styles.rollCell,
                    itemIdx > 0 && { borderTopWidth: 1, borderTopColor: dividerColor },
                  ]}
                >
                  {/* Photo row flanked by left & right vertical sprocket rails */}
                  <View style={styles.rollFrameRow}>
                    <View style={styles.sprocketRail}>
                      {sprocketHoles.map((h) => (
                        <View
                          key={`l_${entry.id}_${h}`}
                          style={[styles.sprocketHoleVert, { backgroundColor: sprocketBg }]}
                        />
                      ))}
                    </View>

                    <View style={styles.rollPhotoWrap}>
                      <SafePhotoImage uri={entry.imageUri} style={styles.photoFill} borderRadius={4} />
                      {mediaList.length > 1 ? (
                        <View style={styles.filmMultiBadge}>
                          <Text style={styles.filmMultiText}>❐{mediaList.length}</Text>
                        </View>
                      ) : null}
                      {entry.audioUri ? (
                        <View style={styles.rollAudioBadge}>
                          <VoicePlayPill
                            audioUri={entry.audioUri}
                            durationSec={entry.audioDurationSec}
                            variant="mini"
                          />
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.sprocketRail}>
                      {sprocketHoles.map((h) => (
                        <View
                          key={`r_${entry.id}_${h}`}
                          style={[styles.sprocketHoleVert, { backgroundColor: sprocketBg }]}
                        />
                      ))}
                    </View>
                  </View>

                  {/* Slim film rebate divider showing frame code, date & status icons */}
                  <View style={styles.rollMetaBar}>
                    <Text style={[styles.rollFrameCode, { color: rebateText }]} numberOfLines={1}>
                      {frameCode} • {meta.dayNum} {meta.monthShort}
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
        ))}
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

  // View 2 (Clean Glass Redesign): Left Spine + Photo-Hero Cards
  leftTimelineWrap: {
    position: 'relative',
    paddingVertical: 4,
    gap: 18,
  },
  leftAxisLine: {
    position: 'absolute',
    left: 6,
    top: 8,
    bottom: 8,
    width: 1.5,
  },
  leftDaySection: {
    gap: 10,
  },
  leftDayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  leftNodeDot: {
    width: 13,
    height: 13,
    borderRadius: 6.5,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  leftDayDate: {
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  leftDayCount: {
    fontSize: 12,
    fontWeight: '600',
  },
  leftCardsCol: {
    marginLeft: 22,
    gap: 12,
  },
  heroTimelineCard: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  heroTopRow: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroMenuBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.48)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroOverlayBottom: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 10,
    gap: 3,
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  heroTime: {
    color: 'rgba(255,255,255,0.76)',
    fontSize: 11,
    fontWeight: '600',
  },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 3,
  },
  heroLocText: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 11,
    fontWeight: '600',
    maxWidth: 160,
  },
  heroGlassChip: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.24)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  heroChipText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
  },
  heroReminderText: {
    fontSize: 12,
  },

  // View 3: Theme-Aware Vertical Memory Roll Filmstrips
  rollContainer: {
    gap: 8,
  },
  rollHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  filmLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  rollColumns: {
    flexDirection: 'row',
    gap: 7,
    alignItems: 'flex-start',
  },
  filmStripColumn: {
    flex: 1,
    minWidth: 0,
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
  rollCell: {
    paddingTop: 5,
    paddingBottom: 4,
  },
  rollFrameRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  sprocketRail: {
    width: 11,
    justifyContent: 'space-evenly',
    alignItems: 'center',
    paddingVertical: 3,
  },
  sprocketHoleVert: {
    width: 5,
    height: 7,
    borderRadius: 1.5,
  },
  rollPhotoWrap: {
    flex: 1,
    aspectRatio: 0.82,
    borderRadius: 4,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#18181B',
  },
  rollAudioBadge: {
    position: 'absolute',
    bottom: 4,
    left: 4,
  },
  rollMetaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 11,
    paddingTop: 3,
  },
  rollFrameCode: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  filmMultiBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.72)',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 6,
  },
  filmMultiText: { color: '#FFFFFF', fontSize: 8.5, fontWeight: '900' },
  mosaicIcons: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  mosaicMiniIcon: { fontSize: 8.5 },
  dayGroupSection: {
    width: '100%',
    alignItems: 'center',
    gap: 14,
  },
  timeBadgePill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  timeBadgeText: { fontSize: 10.5, fontWeight: '800' },
});
