import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import { getTripById, listAllVisibleScrapbookEntries, type ScrapbookEntry, type Trip } from '@/db/repository';
import { buildTripMoodPalette, type TripMoodPalette } from '@/domain/moodPalette';
import { useAppTheme } from '@/theme/ThemeProvider';

export default function TripPaletteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { palette } = useAppTheme();
  const router = useRouter();
  const cardRef = useRef<any>(null);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [photos, setPhotos] = useState<ScrapbookEntry[]>([]);
  const [mood, setMood] = useState<TripMoodPalette | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    const [t, all] = await Promise.all([getTripById(id), listAllVisibleScrapbookEntries()]);
    if (!t) return;
    setTrip(t);
    const linked = all.filter((s) => s.tripId === id);
    setPhotos(linked);
    setMood(buildTripMoodPalette({ tripTitle: t.title, entries: linked }));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleShare = async () => {
    if (!cardRef.current || Platform.OS === 'web') return;
    const uri = await captureRef(cardRef, { format: 'png', quality: 0.95 });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: `${trip?.title ?? 'Trip'} Palette` });
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={[styles.backBtn, { backgroundColor: palette.card, borderColor: palette.border }]}
        >
          <Text style={[styles.backText, { color: palette.ink }]}>{'<'}</Text>
        </Pressable>
        <Text style={[styles.title, { color: palette.ink, flex: 1 }]} numberOfLines={1}>
          {trip ? `${trip.title} • Palette` : 'Trip Palette'}
        </Text>
        <Pressable onPress={handleShare} style={[styles.shareBtn, { backgroundColor: palette.accent }]}>
          <Text style={{ color: palette.accentInk, fontSize: 12, fontWeight: '800' }}>Share</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {mood ? (
          <View ref={cardRef} collapsable={false} style={[styles.poster, { backgroundColor: palette.card, borderColor: palette.border }]}>
            {/* Mini Photo Strip */}
            <View style={styles.photoRow}>
              {[0, 1, 2].map((idx) => {
                const entry = photos[idx];
                return entry?.imageUri ? (
                  <Image key={entry.id} source={{ uri: entry.imageUri }} style={styles.collageImg} />
                ) : (
                  <View
                    key={idx}
                    style={[styles.collageImg, { backgroundColor: mood.swatches[idx % mood.swatches.length].hex }]}
                  />
                );
              })}
            </View>

            {/* 5 Paint Swatches */}
            <Text style={[styles.sectionLabel, { color: palette.sub }]}>SIGNATURE PALETTE</Text>
            <View style={styles.swatchRow}>
              {mood.swatches.map((sw) => (
                <View key={sw.hex} style={styles.swatchCol}>
                  <View style={[styles.swatchBar, { backgroundColor: sw.hex }]} />
                  <Text style={[styles.swatchName, { color: palette.ink }]}>{sw.name}</Text>
                  <Text style={[styles.swatchHex, { color: palette.sub }]}>{sw.hex}</Text>
                </View>
              ))}
            </View>

            {/* Vibe Timeline */}
            <Text style={[styles.sectionLabel, { color: palette.sub, marginTop: 8 }]}>VIBE TIMELINE</Text>
            <View style={styles.timelineBar}>
              {mood.timeline.map((sl, i) => (
                <View key={i} style={{ flex: 1, backgroundColor: sl.hex }} />
              ))}
            </View>
            <View style={styles.timelineLabels}>
              {mood.timeline.map((sl, i) => (
                <View key={i} style={{ flex: 1, alignItems: 'center' }}>
                  <Text style={{ fontSize: 11, fontWeight: '800', color: palette.ink }}>{sl.label}</Text>
                  <Text style={{ fontSize: 10, color: palette.sub }} numberOfLines={1}>
                    {sl.vibe}
                  </Text>
                </View>
              ))}
            </View>

            {/* Stats row */}
            <View style={styles.statsRow}>
              <View style={[styles.statBox, { backgroundColor: palette.tile }]}>
                <Text style={[styles.statVal, { color: palette.ink }]}>{mood.dominantVibe}</Text>
                <Text style={[styles.statKey, { color: palette.sub }]}>Vibe</Text>
              </View>
              <View style={[styles.statBox, { backgroundColor: palette.tile }]}>
                <Text style={[styles.statVal, { color: palette.ink }]}>{mood.warmTonePct}%</Text>
                <Text style={[styles.statKey, { color: palette.sub }]}>Warm</Text>
              </View>
              <View style={[styles.statBox, { backgroundColor: palette.tile }]}>
                <Text style={[styles.statVal, { color: palette.ink }]}>{mood.photoCount}</Text>
                <Text style={[styles.statKey, { color: palette.sub }]}>Photos</Text>
              </View>
            </View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  backBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  backText: { fontSize: 18, fontWeight: '800' },
  title: { fontSize: 18, fontWeight: '900' },
  shareBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  content: { padding: 16, paddingBottom: 40 },
  poster: { borderRadius: 24, borderWidth: 1, padding: 16, gap: 12 },
  photoRow: { flexDirection: 'row', gap: 6, height: 118 },
  collageImg: { flex: 1, borderRadius: 14 },
  sectionLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  swatchRow: { flexDirection: 'row', gap: 8 },
  swatchCol: { flex: 1, alignItems: 'center', gap: 4 },
  swatchBar: { width: '100%', height: 132, borderRadius: 14 },
  swatchName: { fontSize: 11.5, fontWeight: '800' },
  swatchHex: { fontSize: 9.5 },
  timelineBar: { flexDirection: 'row', height: 16, borderRadius: 8, overflow: 'hidden' },
  timelineLabels: { flexDirection: 'row', marginTop: 2 },
  statsRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  statBox: { flex: 1, borderRadius: 14, padding: 10, alignItems: 'center' },
  statVal: { fontSize: 14, fontWeight: '900' },
  statKey: { fontSize: 11, marginTop: 1 },
});
