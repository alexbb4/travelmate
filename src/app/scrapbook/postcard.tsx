import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import { ConfirmDialog, type ConfirmDialogState } from '@/components/ConfirmDialog';
import { GlassSurface } from '@/components/GlassSurface';
import { LiquidBackdrop } from '@/components/LiquidBackdrop';
import { MarkupOverlay } from '@/components/MarkupCanvas';
import { getScrapbookEntry, type ScrapbookEntry } from '@/db/repository';
import { EMPTY_MARKUP_DOC } from '@/domain/markup';
import { parseScrapbookMediaList } from '@/domain/scrapbookMedia';
import { useAppTheme } from '@/theme/ThemeProvider';
import { useResponsive } from '@/theme/responsive';
import { RADII } from '@/theme/tokens';

type PostcardFormat = 'story' | 'square' | 'polaroid';

export default function SharePostcardScreen() {
  const { palette, themeSpec } = useAppTheme();
  const useGlass = themeSpec.surface.useBlur;
  const { formMaxWidth, horizontalPadding, isShortScreen } = useResponsive();
  const router = useRouter();
  const { entryId, photoIdx } = useLocalSearchParams<{
    entryId: string;
    photoIdx?: string;
  }>();

  const cardRef = useRef<React.ComponentRef<typeof View>>(null);
  const [entry, setEntry] = useState<ScrapbookEntry | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(() => {
    const parsed = Number.parseInt(photoIdx ?? '0', 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  });
  const [format, setFormat] = useState<PostcardFormat>('story');
  const [showMarkups, setShowMarkups] = useState(true);
  const [showCaption, setShowCaption] = useState(true);
  const [imageSize, setImageSize] = useState({ width: 300, height: 240 });
  const [exporting, setExporting] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  useEffect(() => {
    if (!entryId) return;
    getScrapbookEntry(entryId).then((loaded) => {
      setEntry(loaded);
      if (loaded) {
        const list = parseScrapbookMediaList(loaded);
        const parsed = Number.parseInt(photoIdx ?? '0', 10);
        const initial =
          Number.isFinite(parsed) && parsed >= 0 && parsed < list.length ? parsed : 0;
        setSelectedIdx(initial);
      }
    });
  }, [entryId, photoIdx]);

  const handleExport = async () => {
    if (!cardRef.current) return;
    try {
      setExporting(true);
      const uri = await captureRef(cardRef as Parameters<typeof captureRef>[0], {
        format: 'png',
        quality: 1,
      });
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        setConfirmDialog({
          title: 'Sharing unavailable',
          message: `Saved image to ${uri}`,
          hideCancel: true,
        });
        return;
      }
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: 'Share Travelmate Postcard',
      });
    } catch (err) {
      setConfirmDialog({
        title: 'Export Error',
        message: err instanceof Error ? err.message : 'Unable to export postcard',
        hideCancel: true,
      });
    } finally {
      setExporting(false);
    }
  };

  const frameHeight =
    format === 'story'
      ? isShortScreen
        ? 250
        : 320
      : format === 'square'
      ? isShortScreen
        ? 210
        : 250
      : 200;
  const mediaItems = entry ? parseScrapbookMediaList(entry) : [];
  const safeIdx =
    mediaItems.length > 0 ? Math.min(Math.max(selectedIdx, 0), mediaItems.length - 1) : 0;
  const activePhoto = mediaItems[safeIdx];
  const activeImageUri = activePhoto?.uri ?? entry?.imageUri;
  const markupDoc = activePhoto?.markups ?? EMPTY_MARKUP_DOC;
  const boundStyle = {
    width: '100%' as const,
    maxWidth: formMaxWidth,
    alignSelf: 'center' as const,
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <LiquidBackdrop />
      <View style={[styles.topBar, boundStyle, { paddingHorizontal: horizontalPadding }]}>
        <Pressable onPress={() => router.back()}>
          <GlassSurface borderRadius={999} style={styles.pillBtn}>
            <Text style={[styles.pillBtnText, { color: palette.ink }]}>← Back</Text>
          </GlassSurface>
        </Pressable>
        <Text style={[styles.headerTitle, { color: palette.ink }]}>Share Postcard</Text>
        <GlassSurface
          borderRadius={999}
          style={[styles.badge, { backgroundColor: palette.accentSoft, borderColor: palette.accent }]}
        >
          <Text style={[styles.badgeText, { color: palette.accent }]}>PNG Export</Text>
        </GlassSurface>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          boundStyle,
          { paddingHorizontal: horizontalPadding },
        ]}
      >
        {/* Format Switcher */}
        <GlassSurface
          borderRadius={16}
          style={[styles.switcher, { backgroundColor: useGlass ? palette.glassStrong : palette.tile }]}
        >
          {(
            [
              { id: 'story', label: 'Story 9:16' },
              { id: 'square', label: 'Post 1:1' },
              { id: 'polaroid', label: 'Framed Print' },
            ] as { id: PostcardFormat; label: string }[]
          ).map((f) => {
            const active = format === f.id;
            return (
              <Pressable
                key={f.id}
                onPress={() => setFormat(f.id)}
                style={[
                  styles.switchItem,
                  active && { backgroundColor: palette.card },
                ]}
              >
                <Text
                  style={[
                    styles.switchText,
                    { color: active ? palette.accent : palette.sub },
                  ]}
                >
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </GlassSurface>
        {mediaItems.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.framePickerRow}
          >
            {mediaItems.map((item, idx) => {
              const active = idx === safeIdx;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setSelectedIdx(idx)}
                  style={[
                    styles.frameChip,
                    {
                      backgroundColor: active ? palette.accentSoft : palette.card,
                      borderColor: active ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <Image source={{ uri: item.uri }} style={styles.frameThumb} resizeMode="cover" />
                  <Text
                    style={[
                      styles.frameChipText,
                      { color: active ? palette.accent : palette.ink },
                    ]}
                  >
                    Photo #{idx + 1}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {/* Capturable Postcard View */}
        <View
          ref={cardRef}
          collapsable={false}
          style={[
            styles.postcardCard,
            {
              backgroundColor: format === 'polaroid' ? '#FFFFFF' : palette.card,
              borderColor: palette.border,
            },
          ]}
        >
          <View
            style={[styles.frame, { height: frameHeight }]}
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout;
              setImageSize({ width, height });
            }}
          >
            {activeImageUri ? (
              <Image
                source={{ uri: activeImageUri }}
                style={styles.photo}
                resizeMode="cover"
              />
            ) : null}
            {showMarkups ? (
              <MarkupOverlay
                doc={markupDoc}
                width={imageSize.width}
                height={imageSize.height}
              />
            ) : null}

            <View style={styles.datePill}>
              <Text style={styles.datePillText} numberOfLines={1}>
                📍{' '}
                {entry?.locationLabel
                  ? `${entry.locationLabel} • `
                  : ''}
                {entry
                  ? new Date(entry.createdAt).toLocaleDateString()
                  : 'Today'}
              </Text>
            </View>

            {showCaption && format !== 'polaroid' && entry ? (
              <View style={styles.overlayCaption}>
                <Text style={styles.overlayTitle}>{entry.title}</Text>
                {entry.caption ? (
                  <Text style={styles.overlaySub}>{entry.caption}</Text>
                ) : null}
              </View>
            ) : null}
          </View>

          {format === 'polaroid' && showCaption && entry ? (
            <View style={styles.polaroidText}>
              <Text style={styles.polaroidTitle}>{entry.title}</Text>
              {entry.caption ? (
                <Text style={styles.polaroidSub}>{entry.caption}</Text>
              ) : null}
            </View>
          ) : null}

          <View style={styles.cardFooter}>
            <Text
              style={[
                styles.footerBrand,
                { color: format === 'polaroid' ? '#57534E' : palette.muted },
              ]}
            >
              Made with Travelmate
            </Text>
            <Text
              style={[
                styles.footerReady,
                { color: format === 'polaroid' ? '#57534E' : palette.muted },
              ]}
            >
              Ready for Social
            </Text>
          </View>
        </View>

        {/* Layer Toggles */}
        <View style={styles.toggleRow}>
          <Pressable
            onPress={() => setShowMarkups((v) => !v)}
            style={{ flex: 1 }}
          >
            <GlassSurface
              variant="card"
              borderRadius={14}
              style={[
                styles.toggleBtn,
                showMarkups && { borderColor: palette.accent },
              ]}
            >
              <Text style={[styles.toggleLabel, { color: palette.ink }]}>✏️ Markups</Text>
              <Text style={[styles.toggleState, { color: palette.accent }]}>
                {showMarkups ? 'ON' : 'OFF'}
              </Text>
            </GlassSurface>
          </Pressable>

          <Pressable
            onPress={() => setShowCaption((v) => !v)}
            style={{ flex: 1 }}
          >
            <GlassSurface
              variant="card"
              borderRadius={14}
              style={[
                styles.toggleBtn,
                showCaption && { borderColor: palette.accent },
              ]}
            >
              <Text style={[styles.toggleLabel, { color: palette.ink }]}>💬 Caption</Text>
              <Text style={[styles.toggleState, { color: palette.accent }]}>
                {showCaption ? 'ON' : 'OFF'}
              </Text>
            </GlassSurface>
          </Pressable>
        </View>

        {/* Social Share Buttons */}
        <View style={styles.shareGrid}>
          <Pressable
            disabled={exporting}
            onPress={handleExport}
            style={[styles.socialBtn, { backgroundColor: '#DD2A7B' }]}
          >
            <Text style={styles.socialWhite}>Story</Text>
          </Pressable>
          <Pressable
            disabled={exporting}
            onPress={handleExport}
            style={[styles.socialBtn, { backgroundColor: '#16A34A' }]}
          >
            <Text style={styles.socialWhite}>Share Status</Text>
          </Pressable>
          <Pressable
            disabled={exporting}
            onPress={handleExport}
            style={[styles.socialBtn, { backgroundColor: palette.ink }]}
          >
            <Text style={[styles.socialDark, { color: palette.bg }]}>
              {exporting ? 'Exporting...' : 'More Apps'}
            </Text>
          </Pressable>
        </View>
      </ScrollView>

      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pillBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  pillBtnText: { fontSize: 12, fontWeight: '700' },
  headerTitle: { fontSize: 15, fontWeight: '800' },
  badge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  badgeText: { fontSize: 11, fontWeight: '800' },
  scroll: { padding: 16, gap: 14 },
  switcher: { flexDirection: 'row', padding: 4, borderRadius: 14, gap: 4 },
  switchItem: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  switchText: { fontSize: 12, fontWeight: '700' },
  framePickerRow: { flexDirection: 'row', gap: 8 },
  frameChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 5,
    paddingRight: 10,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  frameThumb: { width: 22, height: 22, borderRadius: 8 },
  frameChipText: { fontSize: 11, fontWeight: '800' },
  postcardCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  frame: {
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#1C1917',
  },
  photo: { width: '100%', height: '100%' },
  datePill: {
    position: 'absolute',
    top: 10,
    left: 10,
    maxWidth: '88%',
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  datePillText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  overlayCaption: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    right: 10,
    backgroundColor: 'rgba(0,0,0,0.75)',
    borderRadius: 14,
    padding: 10,
    gap: 2,
  },
  overlayTitle: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  overlaySub: { color: 'rgba(255,255,255,0.88)', fontSize: 11 },
  polaroidText: { paddingHorizontal: 6, paddingBottom: 2, gap: 2 },
  polaroidTitle: { color: '#141413', fontSize: 14, fontWeight: '900' },
  polaroidSub: { color: '#57534E', fontSize: 12 },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  footerBrand: { fontSize: 11, fontWeight: '700' },
  footerReady: { fontSize: 11 },
  toggleRow: { flexDirection: 'row', gap: 10 },
  toggleBtn: {
    flex: 1,
    borderRadius: RADII.tile,
    borderWidth: 1.5,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toggleLabel: { fontSize: 12, fontWeight: '800' },
  toggleState: { fontSize: 12, fontWeight: '900' },
  shareGrid: { flexDirection: 'row', gap: 8 },
  socialBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: RADII.tile,
    alignItems: 'center',
  },
  socialWhite: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  socialDark: { fontSize: 12, fontWeight: '800' },
});
