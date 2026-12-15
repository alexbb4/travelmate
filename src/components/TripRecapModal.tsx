import * as Sharing from 'expo-sharing';
import React, { useMemo, useRef, useState } from 'react';
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';

import { ConfirmDialog, type ConfirmDialogState } from '@/components/ConfirmDialog';
import { GlassSurface } from '@/components/GlassSurface';
import type { ScrapbookEntry, Trip } from '@/db/repository';
import { buildMapPathSummary } from '@/domain/mapPath';
import { saveImageToGallery } from '@/services/media';
import { useAppTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

interface TripRecapModalProps {
  visible: boolean;
  trip: Trip;
  entries: ScrapbookEntry[];
  onClose: () => void;
}

export function TripRecapModal({
  visible,
  trip,
  entries,
  onClose,
}: TripRecapModalProps) {
  const { palette } = useAppTheme();
  const [cardDark, setCardDark] = useState(palette.mode === 'dark');
  const [busy, setBusy] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const cardRef = useRef<any>(null);

  const mapSummary = useMemo(() => buildMapPathSummary(entries), [entries]);
  const photos = useMemo(
    () => entries.filter((e) => Boolean(e.imageUri)).slice(0, 4),
    [entries]
  );

  const daysCount = useMemo(() => {
    if (trip.startDate && trip.endDate) {
      const s = new Date(trip.startDate).getTime();
      const e = new Date(trip.endDate).getTime();
      if (Number.isFinite(s) && Number.isFinite(e) && e >= s) {
        return Math.max(1, Math.round((e - s) / 86400000) + 1);
      }
    }
    const daySet = new Set(entries.map((e) => e.createdAt.slice(0, 10)));
    return Math.max(1, daySet.size);
  }, [trip.startDate, trip.endDate, entries]);

  const svgRoute = useMemo(() => {
    const stops = mapSummary.stops;
    if (stops.length < 2) {
      return {
        d: 'M 24 56 Q 110 18 190 42 T 276 28',
        dots: [
          { x: 24, y: 56 },
          { x: 150, y: 36 },
          { x: 276, y: 28 },
        ],
      };
    }
    const lats = stops.map((s) => s.latitude);
    const lons = stops.map((s) => s.longitude);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLon = Math.min(...lons);
    const maxLon = Math.max(...lons);
    const latSpan = Math.max(0.002, maxLat - minLat);
    const lonSpan = Math.max(0.002, maxLon - minLon);
    const pts = stops.map((s) => ({
      x: 24 + ((s.longitude - minLon) / lonSpan) * 252,
      y: 16 + (1 - (s.latitude - minLat) / latSpan) * 52,
    }));
    const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    return { d, dots: [pts[0], pts[Math.floor(pts.length / 2)], pts[pts.length - 1]] };
  }, [mapSummary.stops]);

  const dateLabel = useMemo(() => {
    if (trip.startDate && trip.endDate) {
      const fmt = (iso: string) =>
        new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      return `${fmt(trip.startDate)} – ${fmt(trip.endDate)}`;
    }
    return new Date(trip.createdAt).toLocaleDateString(undefined, {
      month: 'short',
      year: 'numeric',
    });
  }, [trip.startDate, trip.endDate, trip.createdAt]);

  const captureCardUri = async (): Promise<string | null> => {
    if (Platform.OS === 'web') {
      setConfirmDialog({
        title: 'Recap Export',
        message: 'Story image export works natively on Android and iOS devices.',
        hideCancel: true,
      });
      return null;
    }
    if (!cardRef.current) return null;
    return captureRef(cardRef, { format: 'png', quality: 0.95 });
  };

  const handleShare = async () => {
    setBusy(true);
    try {
      const uri = await captureCardUri();
      if (!uri) return;
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'image/png' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveGallery = async () => {
    setBusy(true);
    try {
      const uri = await captureCardUri();
      if (!uri) return;
      const ok = await saveImageToGallery(uri);
      setConfirmDialog({
        title: ok ? 'Saved to Gallery' : 'Permission Needed',
        message: ok
          ? 'Your Trip Recap poster was saved to Device Gallery.'
          : 'Allow Gallery permission to save your Trip Recap.',
        hideCancel: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const posterBg = cardDark ? '#0B1220' : '#F8FAFC';
  const posterMapBg = cardDark ? '#111C2E' : '#E6F0FA';
  const posterInk = cardDark ? '#F8FAFC' : '#0F172A';
  const posterSub = cardDark ? '#94A3B8' : '#475569';
  const posterBorder = cardDark ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.1)';
  const isDarkUi = palette.mode === 'dark';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[
          styles.backdrop,
          { backgroundColor: isDarkUi ? 'rgba(2, 6, 16, 0.72)' : 'rgba(15, 23, 42, 0.48)' },
        ]}
        onPress={onClose}
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={{ width: '100%', maxWidth: 420, alignSelf: 'center' }}
        >
          <GlassSurface variant="modal" borderRadius={24} style={styles.modal}>
            <View style={styles.topRow}>
              <Text style={[styles.modalTitle, { color: palette.ink }]}>✨ Trip Recap</Text>
              <Pressable
                onPress={() => setCardDark((d) => !d)}
                style={[
                  styles.themePill,
                  { backgroundColor: isDarkUi ? '#1E293B' : '#F1F5F9' },
                ]}
              >
                <Text style={[styles.themePillText, { color: palette.ink }]}>
                  {cardDark ? '🌙 Dark Card' : '☀️ Light Card'}
                </Text>
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 500 }} contentContainerStyle={{ alignItems: 'center' }}>
              {/* Capturable Share Poster */}
              <View
                ref={cardRef}
                collapsable={false}
                style={[
                  styles.poster,
                  { backgroundColor: posterBg, borderColor: posterBorder },
                ]}
              >
                <Text style={[styles.posterTitle, { color: posterInk }]} numberOfLines={1}>
                  {trip.emoji} {trip.title.toUpperCase()}
                </Text>

                <View style={[styles.mapSnippet, { backgroundColor: posterMapBg }]}>
                  <Svg width={300} height={80} viewBox="0 0 300 80">
                    <Path
                      d={svgRoute.d}
                      fill="none"
                      stroke="#10B981"
                      strokeWidth={3.5}
                      strokeLinecap="round"
                    />
                    {svgRoute.dots.map((dot, idx) => (
                      <Circle
                        key={idx}
                        cx={dot.x}
                        cy={dot.y}
                        r={4.5}
                        fill="#F59E0B"
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                      />
                    ))}
                  </Svg>
                  <Text style={[styles.mapStats, { color: posterSub }]}>
                    {mapSummary.totalDistanceKm} km • {entries.length} Memories • {daysCount}{' '}
                    {daysCount === 1 ? 'Day' : 'Days'}
                  </Text>
                </View>

                <View style={styles.collage}>
                  {[0, 1, 2, 3].map((slot) => {
                    const item = photos[slot];
                    return (
                      <View
                        key={slot}
                        style={[styles.collageCell, { backgroundColor: posterMapBg }]}
                      >
                        {item ? (
                          <Image
                            source={{ uri: item.imageUri }}
                            style={styles.collageImg}
                            resizeMode="cover"
                          />
                        ) : (
                          <Text style={{ fontSize: 22 }}>{trip.emoji}</Text>
                        )}
                      </View>
                    );
                  })}
                </View>

                <View style={[styles.watermark, { borderColor: posterBorder }]}>
                  <Text style={[styles.watermarkText, { color: posterSub }]}>
                    {dateLabel} • Travelmate
                  </Text>
                </View>
              </View>
            </ScrollView>

            <View style={styles.actions}>
              <Pressable
                disabled={busy}
                onPress={handleSaveGallery}
                style={[
                  styles.btn,
                  { backgroundColor: isDarkUi ? '#1E293B' : '#F1F5F9' },
                ]}
              >
                <Text style={[styles.btnText, { color: palette.ink }]}>Save to Gallery</Text>
              </Pressable>
              <Pressable
                disabled={busy}
                onPress={handleShare}
                style={[styles.btn, { backgroundColor: palette.accent }]}
              >
                <Text style={[styles.btnText, { color: palette.accentInk }]}>
                  Share Story ›
                </Text>
              </Pressable>
            </View>
            <Pressable
              onPress={onClose}
              style={[
                styles.closeBtn,
                { backgroundColor: isDarkUi ? '#1E293B' : '#F1F5F9' },
              ]}
            >
              <Text style={[styles.btnText, { color: palette.sub }]}>Close</Text>
            </Pressable>
          </GlassSurface>
        </Pressable>
      </Pressable>
      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: 16 },
  modal: { padding: 16, gap: 12 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 16, fontWeight: '900' },
  themePill: { borderRadius: RADII.pill, paddingHorizontal: 10, paddingVertical: 6 },
  themePillText: { fontSize: 11, fontWeight: '800' },
  poster: {
    width: '100%',
    borderRadius: 22,
    borderWidth: 1,
    padding: 14,
    gap: 10,
    alignItems: 'center',
  },
  posterTitle: { fontSize: 15, fontWeight: '900', letterSpacing: 0.6 },
  mapSnippet: {
    width: '100%',
    borderRadius: 14,
    paddingVertical: 6,
    alignItems: 'center',
    gap: 2,
  },
  mapStats: { fontSize: 11, fontWeight: '800' },
  collage: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between',
  },
  collageCell: {
    width: '48.5%',
    aspectRatio: 1,
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  collageImg: { width: '100%', height: '100%' },
  watermark: {
    borderRadius: RADII.pill,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  watermarkText: { fontSize: 11, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: 10 },
  btn: { flex: 1, borderRadius: 12, paddingVertical: 11, alignItems: 'center' },
  btnText: { fontSize: 12.5, fontWeight: '800' },
  closeBtn: { borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
});
