import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassSurface } from '@/components/GlassSurface';
import { LiquidBackdrop } from '@/components/LiquidBackdrop';
import { createScrapbookEntry, listTrips, type Trip } from '@/db/repository';
import { useAppTheme } from '@/theme/ThemeProvider';

/**
 * Share-to-Travelmate sheet (opened via `travelmate://share?imageUri=...&title=...`).
 * Lets users route any received photo straight into a Memory or Trip Bill.
 */
export default function ShareToTravelmateScreen() {
  const { palette } = useAppTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ imageUri?: string; title?: string; tripId?: string }>();
  const imageUri = typeof params.imageUri === 'string' ? params.imageUri : '';
  const initialTitle = typeof params.title === 'string' ? params.title : '';

  const [trips, setTrips] = useState<Trip[]>([]);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(
    typeof params.tripId === 'string' && params.tripId ? params.tripId : null
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void listTrips().then((rows) => {
      setTrips(rows);
      if (!selectedTripId && rows.length > 0) {
        setSelectedTripId(rows[0].id);
      }
    });
  }, [selectedTripId]);

  const handleClose = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  const handleSaveAsMemory = async () => {
    if (!imageUri || busy) return;
    setBusy(true);
    try {
      const created = await createScrapbookEntry({
        tripId: selectedTripId,
        imageUri,
        title: initialTitle.trim() || 'Shared Memory',
      });
      router.replace({ pathname: '/scrapbook/[id]', params: { id: created.id } });
    } finally {
      setBusy(false);
    }
  };

  const handleAttachToBill = () => {
    if (!imageUri) return;
    router.replace({
      pathname: '/expense/add',
      params: {
        tripId: selectedTripId ?? trips[0]?.id ?? '',
        prefillTitle: initialTitle.trim(),
        prefillReceiptUri: imageUri,
      },
    });
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <LiquidBackdrop />
      <View style={styles.backdrop}>
        <GlassSurface variant="modal" borderRadius={26} style={styles.sheet}>
          <View style={[styles.handle, { backgroundColor: palette.border }]} />
          <Text style={[styles.title, { color: palette.ink }]}>Save to Travelmate</Text>

          <View style={[styles.previewRow, { backgroundColor: palette.tile }]}>
            {imageUri ? (
              <Image source={{ uri: imageUri }} style={styles.thumb} resizeMode="cover" />
            ) : (
              <View style={[styles.thumb, styles.thumbFallback, { backgroundColor: palette.accentSoft }]}>
                <Text style={{ fontSize: 22 }}>📷</Text>
              </View>
            )}
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.previewTitle, { color: palette.ink }]} numberOfLines={1}>
                {initialTitle.trim() || '1 photo received'}
              </Text>
              <Text style={[styles.previewSub, { color: palette.sub }]}>
                Choose where to save it
              </Text>
            </View>
          </View>

          <Pressable
            disabled={busy || !imageUri}
            onPress={handleSaveAsMemory}
            style={[styles.actionCard, { backgroundColor: palette.accentSoft, borderColor: palette.accent }]}
          >
            <Text style={styles.actionIcon}>📸</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.actionTitle, { color: palette.accent }]}>
                {busy ? 'Saving...' : 'Save as Memory'}
              </Text>
              <Text style={[styles.actionSub, { color: palette.sub }]}>
                Add to Memories with caption, trip tag &amp; GPS
              </Text>
            </View>
          </Pressable>

          <Pressable
            disabled={!imageUri}
            onPress={handleAttachToBill}
            style={[styles.actionCard, { backgroundColor: palette.warmSoft, borderColor: palette.warm }]}
          >
            <Text style={styles.actionIcon}>🧾</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.actionTitle, { color: palette.warm }]}>
                Attach to Trip Bill
              </Text>
              <Text style={[styles.actionSub, { color: palette.sub }]}>
                Log as an expense receipt &amp; split with friends
              </Text>
            </View>
          </Pressable>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
          >
            <Pressable
              onPress={() => setSelectedTripId(null)}
              style={[
                styles.chip,
                {
                  backgroundColor: selectedTripId === null ? palette.accentSoft : palette.tile,
                  borderColor: selectedTripId === null ? palette.accent : palette.border,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: selectedTripId === null ? palette.accent : palette.ink }]}>
                Everyday
              </Text>
            </Pressable>
            {trips.map((t) => {
              const active = selectedTripId === t.id;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => setSelectedTripId(t.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? palette.accentSoft : palette.tile,
                      borderColor: active ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <Text style={[styles.chipText, { color: active ? palette.accent : palette.ink }]}>
                    {t.emoji} {t.title}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Pressable onPress={handleClose} style={[styles.cancelBtn, { backgroundColor: palette.tile }]}>
            <Text style={[styles.cancelText, { color: palette.ink }]}>Cancel</Text>
          </Pressable>
        </GlassSurface>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 14,
  },
  sheet: {
    padding: 18,
    gap: 12,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 16,
  },
  thumb: {
    width: 52,
    height: 52,
    borderRadius: 12,
  },
  thumbFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewTitle: { fontSize: 14, fontWeight: '700' },
  previewSub: { fontSize: 12, fontWeight: '500' },
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  actionIcon: { fontSize: 22 },
  actionTitle: { fontSize: 15, fontWeight: '800' },
  actionSub: { fontSize: 12, fontWeight: '500', marginTop: 1 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: { fontSize: 12.5, fontWeight: '700' },
  cancelBtn: {
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 2,
  },
  cancelText: { fontSize: 14, fontWeight: '700' },
});
