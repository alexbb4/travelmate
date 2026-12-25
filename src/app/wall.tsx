import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { listAllVisibleScrapbookEntries, type ScrapbookEntry } from '@/db/repository';
import { useAppTheme } from '@/theme/ThemeProvider';

const PIN_COLORS = ['#DC2626', '#0D9488', '#D97706', '#2563EB', '#E11D48'];
const ROTATIONS = ['-4.5deg', '3.8deg', '-2.5deg', '4.2deg', '-3.2deg', '2.4deg'];

export default function PolaroidWallScreen() {
  const { palette } = useAppTheme();
  const router = useRouter();
  const [mode, setMode] = useState<'board' | 'fridge'>('board');
  const [entries, setEntries] = useState<ScrapbookEntry[]>([]);

  const load = useCallback(async () => {
    const all = await listAllVisibleScrapbookEntries();
    const favs = all.filter((e) => e.isFavorite);
    setEntries(favs.length > 0 ? favs : all.slice(0, 12));
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const canvasBg = mode === 'board' ? '#C89F72' : '#E2E8F0';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: canvasBg }]} edges={['top']}>
      <View style={[styles.header, { backgroundColor: 'rgba(255,255,255,0.92)', borderBottomColor: 'rgba(0,0,0,0.08)' }]}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>{'<'}</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Pinned Wall</Text>
          <Text style={styles.sub}>{entries.length} Polaroids • Tap any photo to open</Text>
        </View>
        <View style={styles.toggle}>
          <Pressable
            onPress={() => setMode('board')}
            style={[styles.toggleBtn, mode === 'board' && styles.toggleActive]}
          >
            <Text style={[styles.toggleText, mode === 'board' && styles.toggleTextActive]}>Board</Text>
          </Pressable>
          <Pressable
            onPress={() => setMode('fridge')}
            style={[styles.toggleBtn, mode === 'fridge' && styles.toggleActive]}
          >
            <Text style={[styles.toggleText, mode === 'fridge' && styles.toggleTextActive]}>Fridge</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.wall}>
        {entries.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={{ fontSize: 38 }}>📌</Text>
            <Text style={{ fontSize: 16, fontWeight: '800', color: '#1F2937' }}>Your wall is empty</Text>
            <Text style={{ fontSize: 13, color: '#334155', textAlign: 'center' }}>
              Mark memories as Favorites to pin them here as tilted Polaroids.
            </Text>
          </View>
        ) : (
          <View style={styles.grid}>
            {entries.map((entry, idx) => {
              const rot = ROTATIONS[idx % ROTATIONS.length];
              const pinColor = PIN_COLORS[idx % PIN_COLORS.length];
              const useTape = idx % 3 === 1;
              return (
                <Pressable
                  key={entry.id}
                  onPress={() => router.push({ pathname: '/scrapbook/view/[id]', params: { id: entry.id } })}
                  style={[styles.polaroid, { transform: [{ rotate: rot }] }]}
                >
                  {useTape ? (
                    <View
                      style={[
                        styles.washiTape,
                        { backgroundColor: idx % 2 === 0 ? 'rgba(253,230,138,0.82)' : 'rgba(167,243,208,0.82)' },
                      ]}
                    />
                  ) : (
                    <View style={[styles.pushPin, { backgroundColor: pinColor }]} />
                  )}
                  {entry.imageUri ? (
                    <Image source={{ uri: entry.imageUri }} style={styles.photo} resizeMode="cover" />
                  ) : (
                    <View style={[styles.photo, { backgroundColor: '#1E293B', alignItems: 'center', justifyContent: 'center' }]}>
                      <Text style={{ fontSize: 28 }}>📷</Text>
                    </View>
                  )}
                  <Text style={styles.caption} numberOfLines={1}>
                    {entry.title}
                  </Text>
                  <Text style={styles.dateLabel} numberOfLines={1}>
                    {entry.locationLabel || entry.createdAt.slice(0, 10)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>

      <Pressable
        onPress={() => router.push('/(tabs)')}
        style={[styles.fab, { backgroundColor: palette.ink }]}
      >
        <Text style={{ color: palette.card, fontWeight: '800', fontSize: 13 }}>+ Add Favorite</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backText: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  title: { fontSize: 18, fontWeight: '900', color: '#0F172A' },
  sub: { fontSize: 11.5, color: '#475569' },
  toggle: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 999,
    padding: 3,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  toggleBtn: { paddingHorizontal: 11, paddingVertical: 5, borderRadius: 999 },
  toggleActive: { backgroundColor: '#FFFFFF', shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, elevation: 2 },
  toggleText: { fontSize: 12, fontWeight: '700', color: '#64748B' },
  toggleTextActive: { color: '#0F172A' },
  wall: { padding: 18, paddingBottom: 96 },
  emptyWrap: { alignItems: 'center', gap: 10, paddingVertical: 64, paddingHorizontal: 24 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', gap: 18 },
  polaroid: {
    width: 152,
    backgroundColor: '#FFFFFF',
    padding: 8,
    paddingBottom: 14,
    borderRadius: 4,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
    position: 'relative',
  },
  pushPin: {
    width: 14,
    height: 14,
    borderRadius: 7,
    position: 'absolute',
    top: -6,
    alignSelf: 'center',
    zIndex: 4,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 4,
  },
  washiTape: {
    width: 44,
    height: 13,
    position: 'absolute',
    top: -6,
    alignSelf: 'center',
    zIndex: 4,
    transform: [{ rotate: '-2deg' }],
  },
  photo: { width: '100%', height: 122, borderRadius: 2 },
  caption: { fontSize: 12.5, fontWeight: '800', color: '#1F2937', textAlign: 'center', marginTop: 8, fontStyle: 'italic' },
  dateLabel: { fontSize: 10.5, color: '#64748B', textAlign: 'center', marginTop: 1 },
  fab: {
    position: 'absolute',
    bottom: 24,
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOpacity: 0.24,
    shadowRadius: 8,
    elevation: 6,
  },
});
