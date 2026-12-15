import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppLoadingOverlay } from '@/components/AppLoader';
import { ConfirmDialog, type ConfirmDialogState } from '@/components/ConfirmDialog';
import { GlassSurface } from '@/components/GlassSurface';
import { LiquidBackdrop } from '@/components/LiquidBackdrop';
import { MarkupOverlay } from '@/components/MarkupCanvas';
import { VoicePlayPill } from '@/components/VoiceAudioBar';
import {
  getLinkedExpenseForScrapbook,
  getScrapbookEntry,
  linkExpenseToScrapbook,
  listScrapbookEntries,
  listTripExpenses,
  listTrips,
  toggleScrapbookFavorite,
  type ScrapbookEntry,
  type Trip,
} from '@/db/repository';
import { formatMinorAmount } from '@/domain/currency';
import { parseScrapbookMediaList, type ScrapbookPhotoItem } from '@/domain/scrapbookMedia';
import type { ExpenseRecord } from '@/domain/settlement';
import { VIBE_TAGS } from '@/domain/tripInsights';
import { saveFileToUserFolder, saveImageToGallery } from '@/services/media';
import { useAppTheme } from '@/theme/ThemeProvider';
import { useResponsive } from '@/theme/responsive';
import { RADII } from '@/theme/tokens';

interface GallerySlide {
  key: string;
  entry: ScrapbookEntry;
  photo: ScrapbookPhotoItem;
  photoIndexInEntry: number;
}

export default function ScrapbookGalleryViewScreen() {
  const { palette, themeSpec } = useAppTheme();
  const useGlass = themeSpec.surface.useBlur;
  const isDark = palette.mode === 'dark';
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const { isTablet, galleryMaxWidth, horizontalPadding } = useResponsive();
  const router = useRouter();
  const { id, ids, autoplay } = useLocalSearchParams<{
    id: string;
    ids?: string;
    autoplay?: string;
  }>();

  const [entry, setEntry] = useState<ScrapbookEntry | null>(null);
  const [scrapEntries, setScrapEntries] = useState<ScrapbookEntry[]>([]);
  const [activeEntryId, setActiveEntryId] = useState<string | null>(id ?? null);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [showMarkups, setShowMarkups] = useState(true);
  const [reelPlaying, setReelPlaying] = useState(autoplay === '1');
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState(0);
  const [lightboxZoomed, setLightboxZoomed] = useState(false);
  const [lightboxChromeVisible, setLightboxChromeVisible] = useState(true);
  const [savingMedia, setSavingMedia] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [linkedExpense, setLinkedExpense] = useState<ExpenseRecord | null>(null);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [tripExpenses, setTripExpenses] = useState<ExpenseRecord[]>([]);

  const carouselRef = useRef<FlatList<GallerySlide>>(null);
  const lightboxRef = useRef<FlatList<GallerySlide>>(null);
  const lastLightboxTapRef = useRef<number>(0);

  const loadData = useCallback(async () => {
    if (!id) return;
    const [loaded, allTrips] = await Promise.all([getScrapbookEntry(id), listTrips()]);
    setEntry(loaded);
    setTrips(allTrips);

    const idList = ids
      ? ids
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    if (idList.length > 0) {
      const allEntries = await listScrapbookEntries();
      const byId = new Map(allEntries.map((item) => [item.id, item]));
      const ordered = idList
        .map((itemId) => byId.get(itemId))
        .filter((item): item is ScrapbookEntry => Boolean(item));
      if (loaded && !ordered.some((item) => item.id === loaded.id)) {
        ordered.unshift(loaded);
      }
      setScrapEntries(ordered.length > 0 ? ordered : loaded ? [loaded] : []);
      setActiveEntryId((prev) =>
        prev && ordered.some((item) => item.id === prev) ? prev : loaded?.id ?? ordered[0]?.id ?? null
      );
    } else if (loaded?.tripId && autoplay === '1') {
      const sameTrip = await listScrapbookEntries(loaded.tripId);
      setScrapEntries(sameTrip.length > 0 ? sameTrip : [loaded]);
      setActiveEntryId(loaded.id);
    } else if (loaded) {
      setScrapEntries([loaded]);
      setActiveEntryId(loaded.id);
    }
  }, [id, ids, autoplay]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const activeScrapIdx = useMemo(() => {
    if (scrapEntries.length === 0) return 0;
    const idx = scrapEntries.findIndex((item) => item.id === activeEntryId);
    return idx >= 0 ? idx : 0;
  }, [scrapEntries, activeEntryId]);

  const selectedEntry = scrapEntries[activeScrapIdx] ?? entry;

  const currentEntrySlides: GallerySlide[] = useMemo(() => {
    if (!selectedEntry) return [];
    return parseScrapbookMediaList(selectedEntry).map((photo, idx) => ({
      key: `${selectedEntry.id}_${photo.id}_${idx}`,
      entry: selectedEntry,
      photo,
      photoIndexInEntry: idx,
    }));
  }, [selectedEntry]);

  const allReelSlides: GallerySlide[] = useMemo(() => {
    const sourceEntries =
      scrapEntries.length > 0 ? scrapEntries : selectedEntry ? [selectedEntry] : [];
    const list: GallerySlide[] = [];
    for (const item of sourceEntries) {
      const photos = parseScrapbookMediaList(item);
      photos.forEach((photo, idx) => {
        list.push({
          key: `${item.id}_${photo.id}_${idx}`,
          entry: item,
          photo,
          photoIndexInEntry: idx,
        });
      });
    }
    return list;
  }, [scrapEntries, selectedEntry]);

  const slides = reelPlaying ? allReelSlides : currentEntrySlides;
  const safeSlideIdx = Math.min(activeSlideIdx, Math.max(0, slides.length - 1));
  const currentSlide = slides[safeSlideIdx];
  const activeEntry = currentSlide?.entry ?? selectedEntry;

  useEffect(() => {
    let cancelled = false;
    if (!activeEntry?.id) {
      setLinkedExpense(null);
      return;
    }
    getLinkedExpenseForScrapbook(activeEntry.id)
      .then((found) => {
        if (!cancelled) setLinkedExpense(found);
      })
      .catch(() => {
        if (!cancelled) setLinkedExpense(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeEntry?.id, entry?.id]);

  // Sync activeEntryId when reel advances into another scrap
  useEffect(() => {
    if (reelPlaying && currentSlide?.entry?.id && currentSlide.entry.id !== activeEntryId) {
      setActiveEntryId(currentSlide.entry.id);
    }
  }, [reelPlaying, currentSlide?.entry?.id, activeEntryId]);

  // Hands-Free Story Slideshow Reel (auto-advance every 3s across all visible scraps)
  useEffect(() => {
    if (!reelPlaying || slides.length <= 1) return;
    const timer = setInterval(() => {
      setActiveSlideIdx((prev) => {
        const next = (prev + 1) % slides.length;
        carouselRef.current?.scrollToIndex({ index: next, animated: true });
        return next;
      });
    }, 3000);
    return () => clearInterval(timer);
  }, [reelPlaying, slides.length]);

  const isTabletSplit = isTablet && winWidth >= 740;
  const stageWidth = isTabletSplit
    ? Math.min(Math.round((Math.min(winWidth, galleryMaxWidth) - horizontalPadding * 2 - 16) * 0.56), 540)
    : Math.min(winWidth - horizontalPadding * 2, 560);
  const stageHeight = isTabletSplit
    ? Math.max(360, Math.min(winHeight * 0.65, 520))
    : Math.max(250, Math.min(winHeight * 0.48, 430));

  const jumpToSlide = (idx: number) => {
    if (idx < 0 || idx >= slides.length) return;
    setActiveSlideIdx(idx);
    carouselRef.current?.scrollToIndex({ index: idx, animated: true });
  };

  const goScrapByDelta = useCallback(
    (delta: number) => {
      if (scrapEntries.length <= 1) return;
      const nextIdx = (activeScrapIdx + delta + scrapEntries.length) % scrapEntries.length;
      const target = scrapEntries[nextIdx];
      if (!target) return;
      setReelPlaying(false);
      setActiveEntryId(target.id);
      setActiveSlideIdx(0);
      carouselRef.current?.scrollToOffset({ offset: 0, animated: false });
    },
    [scrapEntries, activeScrapIdx]
  );

  // Horizontal swipe gesture on outer card/single-photo stage moves between scraps
  const scrapSwipeResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          !reelPlaying &&
          scrapEntries.length > 1 &&
          Math.abs(gesture.dx) > 28 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.4,
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dx < -45) {
            goScrapByDelta(1);
          } else if (gesture.dx > 45) {
            goScrapByDelta(-1);
          }
        },
      }),
    [reelPlaying, scrapEntries.length, goScrapByDelta]
  );

  const openFullscreenLightbox = (slide: GallerySlide) => {
    setReelPlaying(false);
    const targetEntryId = slide.entry.id;
    if (targetEntryId !== activeEntryId) {
      setActiveEntryId(targetEntryId);
    }
    setLightboxIdx(slide.photoIndexInEntry);
    setLightboxZoomed(false);
    setLightboxChromeVisible(true);
    setLightboxOpen(true);
    setTimeout(() => {
      lightboxRef.current?.scrollToIndex({
        index: slide.photoIndexInEntry,
        animated: false,
      });
    }, 30);
  };

  const handleLightboxTap = () => {
    const now = Date.now();
    if (now - lastLightboxTapRef.current < 280) {
      setLightboxZoomed((z) => !z);
      lastLightboxTapRef.current = 0;
    } else {
      lastLightboxTapRef.current = now;
      setLightboxChromeVisible((v) => !v);
    }
  };

  const handleToggleFavorite = async () => {
    if (!activeEntry) return;
    const next = !activeEntry.isFavorite;
    await toggleScrapbookFavorite(activeEntry.id, next);
    setEntry((prev) => (prev && prev.id === activeEntry.id ? { ...prev, isFavorite: next } : prev));
    setScrapEntries((prev) =>
      prev.map((e) => (e.id === activeEntry.id ? { ...e, isFavorite: next } : e))
    );
  };

  const handleSaveCurrentPhoto = () => {
    const uri = currentSlide?.photo.uri ?? activeEntry?.imageUri;
    if (!uri) return;
    setConfirmDialog({
      title: 'Save Image Copy',
      message: 'Choose where to save a copy of this photo:',
      confirmLabel: 'Device Gallery',
      onConfirm: async () => {
        setSavingMedia(true);
        try {
          await saveImageToGallery(uri);
          setConfirmDialog({
            title: 'Saved to Gallery',
            message: 'Saved to your Travelmate gallery album.',
            hideCancel: true,
          });
        } catch (err) {
          setConfirmDialog({
            title: 'Save Failed',
            message: err instanceof Error ? err.message : 'Unable to save to Gallery.',
            hideCancel: true,
          });
        } finally {
          setSavingMedia(false);
        }
      },
    });
  };

  const handleSaveToFolder = async () => {
    const uri = currentSlide?.photo.uri ?? activeEntry?.imageUri;
    if (!uri) return;
    setSavingMedia(true);
    try {
      const ok = await saveFileToUserFolder(
        uri,
        `${(activeEntry?.title || 'snap').slice(0, 20)}_${Date.now()}.jpg`,
        'image/jpeg'
      );
      if (ok) {
        setConfirmDialog({
          title: 'Saved to Folder',
          message: 'Image exported to your selected folder.',
          hideCancel: true,
        });
      }
    } catch (err) {
      setConfirmDialog({
        title: 'Save Failed',
        message: err instanceof Error ? err.message : 'Unable to save file.',
        hideCancel: true,
      });
    } finally {
      setSavingMedia(false);
    }
  };

  const tripMeta = useMemo(
    () => trips.find((t) => t.id === activeEntry?.tripId) ?? null,
    [trips, activeEntry?.tripId]
  );
  const vibeMeta = useMemo(
    () => VIBE_TAGS.find((v) => v.id === activeEntry?.vibeTag) ?? null,
    [activeEntry?.vibeTag]
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <LiquidBackdrop />
      {/* Top Frosted Header */}
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()}>
          <GlassSurface borderRadius={999} style={styles.frostedPill}>
            <Text style={[styles.frostedText, { color: palette.ink }]}>← Back</Text>
          </GlassSurface>
        </Pressable>

        <View style={styles.topRight}>
          <Pressable onPress={handleToggleFavorite}>
            <GlassSurface
              borderRadius={999}
              style={[
                styles.frostedPill,
                activeEntry?.isFavorite && {
                  backgroundColor: palette.warmSoft,
                  borderColor: palette.warm,
                },
              ]}
            >
              <Text
                style={[
                  styles.frostedText,
                  { color: activeEntry?.isFavorite ? palette.warm : palette.ink },
                ]}
              >
                {activeEntry?.isFavorite ? '★ Starred' : '☆ Star'}
              </Text>
            </GlassSurface>
          </Pressable>

          {activeEntry ? (
            <Pressable
              onPress={() =>
                router.push({ pathname: '/scrapbook/[id]', params: { id: activeEntry.id } })
              }
            >
              <GlassSurface borderRadius={999} style={styles.frostedPill}>
                <Text style={[styles.frostedText, { color: palette.ink }]}>✏️ Edit</Text>
              </GlassSurface>
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingHorizontal: horizontalPadding, maxWidth: galleryMaxWidth, width: '100%', alignSelf: 'center' },
          isTabletSplit && styles.scrollTabletSplit,
        ]}
      >
        {/* Outer Scrap-to-Scrap Pager Strip */}
        {scrapEntries.length > 1 && !reelPlaying ? (
          <View style={[styles.scrapPagerBar, { width: stageWidth }]}>
            <Pressable onPress={() => goScrapByDelta(-1)}>
              <GlassSurface borderRadius={999} style={styles.scrapPagerBtn}>
                <Text style={[styles.scrapPagerText, { color: palette.ink }]}>‹ Prev Scrap</Text>
              </GlassSurface>
            </Pressable>
            <Text style={[styles.scrapPagerCount, { color: palette.sub }]}>
              {activeScrapIdx + 1} / {scrapEntries.length}
            </Text>
            <Pressable onPress={() => goScrapByDelta(1)}>
              <GlassSurface borderRadius={999} style={styles.scrapPagerBtn}>
                <Text style={[styles.scrapPagerText, { color: palette.ink }]}>Next Scrap ›</Text>
              </GlassSurface>
            </Pressable>
          </View>
        ) : null}

        {/* Hero Photo Stage */}
        <View
          style={[
            styles.stageWrap,
            {
              width: stageWidth,
              height: stageHeight,
              backgroundColor: isDark ? '#070A10' : palette.tile,
              borderColor: useGlass ? palette.glassBorder : palette.border,
            },
          ]}
          {...(currentEntrySlides.length <= 1 ? scrapSwipeResponder.panHandlers : {})}
        >
          <FlatList
            ref={carouselRef}
            data={slides}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(item) => item.key}
            getItemLayout={(_, index) => ({
              length: stageWidth,
              offset: stageWidth * index,
              index,
            })}
            onMomentumScrollEnd={(e) => {
              const idx = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, stageWidth));
              setActiveSlideIdx(idx);
            }}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => openFullscreenLightbox(item)}
                style={{ width: stageWidth, height: stageHeight, overflow: 'hidden' }}
              >
                <Image
                  source={{ uri: item.photo.uri }}
                  style={styles.heroImg}
                  resizeMode="contain"
                />
                {showMarkups ? (
                  <MarkupOverlay
                    doc={item.photo.markups}
                    width={stageWidth}
                    height={stageHeight}
                  />
                ) : null}
              </Pressable>
            )}
          />

          {/* Floating Story Reel Toggle */}
          {(reelPlaying || allReelSlides.length > 1) ? (
            <Pressable
              onPress={() => {
                setActiveSlideIdx(0);
                setReelPlaying((p) => !p);
              }}
              style={[
                styles.reelPill,
                reelPlaying && { backgroundColor: palette.accent, borderColor: palette.accent },
              ]}
            >
              <Text
                style={[
                  styles.reelText,
                  reelPlaying && { color: palette.accentInk },
                ]}
              >
                {reelPlaying ? '❚❚ Pause Reel' : '🎬 Play Reel'}
              </Text>
            </Pressable>
          ) : null}

          {/* Bottom Stage Thumbnails + Photo Counter */}
          <View style={styles.stageFooter} pointerEvents="box-none">
            {slides.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.thumbRow}
              >
                {slides.map((s, idx) => {
                  const active = idx === safeSlideIdx;
                  return (
                    <Pressable
                      key={s.key}
                      onPress={() => jumpToSlide(idx)}
                      style={[
                        styles.thumbBox,
                        active && { borderColor: palette.accent, transform: [{ scale: 1.07 }] },
                      ]}
                    >
                      <Image source={{ uri: s.photo.uri }} style={styles.thumbImg} resizeMode="cover" />
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : (
              <View />
            )}

            <View style={styles.counterPill}>
              <Text style={styles.counterText}>
                {slides.length > 0 ? `${safeSlideIdx + 1} / ${slides.length}` : '1 / 1'}
              </Text>
            </View>
          </View>
        </View>

        {/* Story Details Card (swipe left/right to move between memories) */}
        {activeEntry ? (
          <GlassSurface
            variant="card"
            borderRadius={24}
            style={[styles.sheet, isTabletSplit && styles.sheetTabletSplit]}
          >
            <View style={{ gap: 11 }} {...scrapSwipeResponder.panHandlers}>
              <View style={styles.badgeRow}>
                {tripMeta ? (
                  <View style={[styles.chip, { backgroundColor: palette.accentSoft }]}>
                    <Text style={[styles.chipText, { color: palette.accent }]}>
                      {tripMeta.emoji} {tripMeta.title}
                    </Text>
                  </View>
                ) : null}
                {vibeMeta ? (
                  <View style={[styles.chip, { backgroundColor: palette.warmSoft }]}>
                    <Text style={[styles.chipText, { color: palette.warm }]}>
                      {vibeMeta.emoji} {vibeMeta.label}
                    </Text>
                  </View>
                ) : null}
                <View
                  style={[
                    styles.chip,
                    { backgroundColor: useGlass ? palette.glassStrong : palette.tile },
                  ]}
                >
                  <Text style={[styles.chipText, { color: palette.sub }]}>
                    {activeEntry.locationLabel ? `📍 ${activeEntry.locationLabel} • ` : ''}
                    {new Date(activeEntry.createdAt).toLocaleDateString()}
                  </Text>
                </View>
              </View>

              <Text style={[styles.title, { color: palette.ink }]}>{activeEntry.title}</Text>
              {activeEntry.caption ? (
                <Text style={[styles.caption, { color: palette.sub }]}>{activeEntry.caption}</Text>
              ) : null}

              {/* Linked Trip Expense Badge / Link Trigger */}
              <View style={styles.expenseLinkRow}>
                {linkedExpense ? (
                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: '/trip/[id]/settle',
                        params: { id: linkedExpense.tripId },
                      })
                    }
                    style={[
                      styles.expenseBadge,
                      { backgroundColor: palette.accentSoft, borderColor: palette.accent },
                    ]}
                  >
                    <Text style={[styles.expenseBadgeText, { color: palette.accent }]}>
                      💸 {formatMinorAmount(linkedExpense.amountMinor, linkedExpense.currencyCode)} • Split{' '}
                      {Math.max(1, linkedExpense.splits.length)} ways ›
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={async () => {
                    const targetTripId =
                      activeEntry.tripId && activeEntry.tripId !== 'everyday'
                        ? activeEntry.tripId
                        : trips[0]?.id;
                    if (targetTripId) {
                      const list = await listTripExpenses(targetTripId);
                      setTripExpenses(list);
                    } else {
                      setTripExpenses([]);
                    }
                    setLinkModalOpen(true);
                  }}
                  style={[
                    styles.expenseBadge,
                    {
                      backgroundColor: useGlass ? palette.glassStrong : palette.tile,
                      borderColor: useGlass ? palette.glassBorder : palette.border,
                    },
                  ]}
                >
                  <Text style={[styles.expenseBadgeText, { color: palette.ink }]}>
                    {linkedExpense ? 'Change Link' : '💸 + Link Expense'}
                  </Text>
                </Pressable>
              </View>

              {/* Voice Story Playback */}
              {activeEntry.audioUri ? (
                <VoicePlayPill
                  audioUri={activeEntry.audioUri}
                  durationSec={activeEntry.audioDurationSec}
                  variant="bar"
                  onError={(msg) =>
                    setConfirmDialog({
                      title: 'Voice Playback',
                      message: msg,
                      hideCancel: true,
                    })
                  }
                />
              ) : null}

              {/* One-Thumb Action Strip */}
              <View style={styles.actionRow}>
                <Pressable
                  onPress={() => setShowMarkups((m) => !m)}
                  style={{ flex: 1 }}
                >
                  <GlassSurface
                    borderRadius={14}
                    style={[
                      styles.actionBtn,
                      showMarkups && { backgroundColor: palette.accentSoft, borderColor: palette.accent },
                    ]}
                  >
                    <Text
                      style={[
                        styles.actionText,
                        { color: showMarkups ? palette.accent : palette.ink },
                      ]}
                    >
                      {showMarkups ? '✏️ Pins ON' : '✏️ Pins OFF'}
                    </Text>
                  </GlassSurface>
                </Pressable>

                {slides.length > 1 ? (
                  <Pressable
                    onPress={() => setReelPlaying((p) => !p)}
                    style={{ flex: 1 }}
                  >
                    <GlassSurface
                      borderRadius={14}
                      style={[
                        styles.actionBtn,
                        reelPlaying && { backgroundColor: palette.accentSoft, borderColor: palette.accent },
                      ]}
                    >
                      <Text
                        style={[
                          styles.actionText,
                          { color: reelPlaying ? palette.accent : palette.ink },
                        ]}
                      >
                        {reelPlaying ? '❚❚ Stop' : '🎬 Reel'}
                      </Text>
                    </GlassSurface>
                  </Pressable>
                ) : null}

                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: '/scrapbook/postcard',
                      params: {
                        entryId: activeEntry.id,
                        photoIdx: String(currentSlide?.photoIndexInEntry ?? 0),
                      },
                    })
                  }
                  style={{ flex: 1 }}
                >
                  <GlassSurface borderRadius={14} style={styles.actionBtn}>
                    <Text style={[styles.actionText, { color: palette.ink }]}>📤 Postcard</Text>
                  </GlassSurface>
                </Pressable>

                <Pressable
                  onPress={handleSaveCurrentPhoto}
                  onLongPress={handleSaveToFolder}
                  style={{ flex: 1 }}
                >
                  <GlassSurface borderRadius={14} style={styles.actionBtn}>
                    <Text style={[styles.actionText, { color: palette.ink }]}>💾 Save</Text>
                  </GlassSurface>
                </Pressable>
              </View>
            </View>
          </GlassSurface>
        ) : null}
      </ScrollView>

      <Modal
        visible={lightboxOpen}
        transparent={false}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setLightboxOpen(false)}
      >
        <View style={styles.lightboxRoot}>
          <FlatList
            ref={lightboxRef}
            data={currentEntrySlides}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(item) => `lb_${item.key}`}
            getItemLayout={(_, index) => ({
              length: winWidth,
              offset: winWidth * index,
              index,
            })}
            onMomentumScrollEnd={(e) => {
              const idx = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, winWidth));
              setLightboxIdx(idx);
              setLightboxZoomed(false);
            }}
            renderItem={({ item }) => (
              <Pressable
                onPress={handleLightboxTap}
                style={{ width: winWidth, height: winHeight, justifyContent: 'center', alignItems: 'center' }}
              >
                <Image
                  source={{ uri: item.photo.uri }}
                  style={[
                    { width: winWidth, height: winHeight },
                    lightboxZoomed && { transform: [{ scale: 2 }] },
                  ]}
                  resizeMode="contain"
                />
                {showMarkups ? (
                  <MarkupOverlay
                    doc={item.photo.markups}
                    width={winWidth}
                    height={winHeight}
                  />
                ) : null}
              </Pressable>
            )}
          />

          {lightboxChromeVisible ? (
            <SafeAreaView style={styles.lightboxChrome} pointerEvents="box-none">
              <View style={styles.lightboxTopRow} pointerEvents="box-none">
                <View style={styles.lightboxCounterPill}>
                  <Text style={styles.lightboxCounterText}>
                    {Math.min(lightboxIdx + 1, Math.max(1, currentEntrySlides.length))} /{' '}
                    {Math.max(1, currentEntrySlides.length)}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setLightboxOpen(false)}
                  style={styles.lightboxCloseBtn}
                >
                  <Text style={styles.lightboxCloseText}>✕</Text>
                </Pressable>
              </View>
            </SafeAreaView>
          ) : null}
        </View>
      </Modal>

      <Modal
        visible={linkModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setLinkModalOpen(false)}
      >
        <Pressable
          style={[
            styles.linkBackdrop,
            { backgroundColor: isDark ? 'rgba(2, 6, 16, 0.72)' : 'rgba(15, 23, 42, 0.48)' },
          ]}
          onPress={() => setLinkModalOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 460, alignSelf: 'center' }}
          >
            <GlassSurface variant="modal" borderRadius={22} style={styles.linkCard}>
              <Text style={[styles.linkTitle, { color: palette.ink }]}>
                Link to Trip Expense
              </Text>
              {activeEntry ? (
                <Pressable
                  onPress={() => {
                    setLinkModalOpen(false);
                    const targetTripId =
                      activeEntry.tripId && activeEntry.tripId !== 'everyday'
                        ? activeEntry.tripId
                        : trips[0]?.id;
                    router.push({
                      pathname: '/expense/add',
                      params: {
                        tripId: targetTripId ?? '',
                        scrapbookEntryId: activeEntry.id,
                        prefillTitle: activeEntry.title,
                        prefillReceiptUri: currentSlide?.photo.uri ?? activeEntry.imageUri,
                      },
                    });
                  }}
                  style={[styles.linkPrimaryBtn, { backgroundColor: palette.accent }]}
                >
                  <Text style={[styles.linkPrimaryText, { color: palette.accentInk }]}>
                    + Log New Expense for This Memory
                  </Text>
                </Pressable>
              ) : null}

              {linkedExpense ? (
                <Pressable
                  onPress={async () => {
                    await linkExpenseToScrapbook(linkedExpense.id, null);
                    setLinkedExpense(null);
                    setLinkModalOpen(false);
                  }}
                  style={[styles.linkRow, { backgroundColor: palette.dangerSoft }]}
                >
                  <Text style={[styles.linkRowTitle, { color: palette.danger }]}>
                    Unlink "{linkedExpense.title}"
                  </Text>
                </Pressable>
              ) : null}

              {tripExpenses.length > 0 ? (
                <ScrollView style={{ maxHeight: 220 }} contentContainerStyle={{ gap: 6 }}>
                  {tripExpenses.map((exp) => {
                    const isCur = linkedExpense?.id === exp.id;
                    return (
                      <Pressable
                        key={exp.id}
                        onPress={async () => {
                          if (!activeEntry) return;
                          await linkExpenseToScrapbook(exp.id, activeEntry.id);
                          setLinkedExpense({ ...exp, scrapbookEntryId: activeEntry.id });
                          setLinkModalOpen(false);
                        }}
                        style={[
                          styles.linkRow,
                          {
                            backgroundColor: isCur
                              ? palette.accentSoft
                              : isDark
                                ? '#1E293B'
                                : '#F1F5F9',
                            borderWidth: 1,
                            borderColor: isCur ? palette.accent : 'transparent',
                          },
                        ]}
                      >
                        <Text style={[styles.linkRowTitle, { color: palette.ink }]} numberOfLines={1}>
                          {exp.title}
                        </Text>
                        <Text style={[styles.linkRowAmt, { color: palette.accent }]}>
                          {formatMinorAmount(exp.amountMinor, exp.currencyCode)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}

              <Pressable
                onPress={() => setLinkModalOpen(false)}
                style={[
                  styles.linkCloseBtn,
                  { backgroundColor: isDark ? '#1E293B' : '#F1F5F9' },
                ]}
              >
                <Text style={[styles.linkRowTitle, { color: palette.ink }]}>Close</Text>
              </Pressable>
            </GlassSurface>
          </Pressable>
        </Pressable>
      </Modal>

      <AppLoadingOverlay visible={savingMedia} label="Saving image..." sublabel="Copying to selected location" />
      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  frostedPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  frostedText: { fontSize: 12, fontWeight: '800' },
  scroll: { paddingHorizontal: 12, paddingBottom: 28, gap: 14, alignItems: 'center' },
  scrollTabletSplit: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: 18,
    paddingTop: 10,
  },
  stageWrap: {
    borderRadius: 26,
    overflow: 'hidden',
    borderWidth: 1,
  },
  heroImg: { width: '100%', height: '100%' },
  reelPill: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: 'rgba(15,23,42,0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  reelText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  stageFooter: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  thumbRow: { gap: 6 },
  thumbBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.4)',
  },
  thumbImg: { width: '100%', height: '100%' },
  counterPill: {
    backgroundColor: 'rgba(15,23,42,0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  counterText: { color: '#F8FAFC', fontSize: 10.5, fontWeight: '800' },
  sheet: {
    width: '100%',
    maxWidth: 520,
    borderRadius: 24,
    padding: 16,
  },
  sheetTabletSplit: {
    flex: 1,
    minWidth: 260,
    maxWidth: 420,
  },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  chipText: { fontSize: 10.5, fontWeight: '800' },
  title: { fontSize: 18, fontWeight: '900' },
  caption: { fontSize: 13, lineHeight: 19 },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  actionBtn: {
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: { fontSize: 11, fontWeight: '800' },
  scrapPagerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  scrapPagerBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  scrapPagerText: { fontSize: 11, fontWeight: '800' },
  scrapPagerCount: { fontSize: 11, fontWeight: '700' },
  lightboxRoot: {
    flex: 1,
    backgroundColor: '#000000',
  },
  lightboxChrome: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  lightboxTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  lightboxCounterPill: {
    backgroundColor: 'rgba(15,23,42,0.72)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  lightboxCounterText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  lightboxCloseBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(15,23,42,0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxCloseText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  expenseLinkRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  expenseBadge: {
    borderRadius: RADII.pill,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  expenseBadgeText: { fontSize: 12, fontWeight: '800' },
  linkBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  linkCard: {
    padding: 18,
    gap: 10,
  },
  linkTitle: { fontSize: 16, fontWeight: '800' },
  linkPrimaryBtn: {
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  linkPrimaryText: { fontSize: 13, fontWeight: '800' },
  linkRow: {
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  linkRowTitle: { fontSize: 13, fontWeight: '700', flex: 1 },
  linkRowAmt: { fontSize: 13, fontWeight: '800' },
  linkCloseBtn: {
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
});
