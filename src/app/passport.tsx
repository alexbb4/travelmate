import { useFocusEffect, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import { BackButton } from '@/components/BackButton';
import { GlassSurface } from '@/components/GlassSurface';
import { LiquidBackdrop } from '@/components/LiquidBackdrop';
import { listScrapbookEntries, listTrips } from '@/db/repository';
import { buildPassportStamps, type PassportStamp } from '@/domain/passport';
import { useAppTheme } from '@/theme/ThemeProvider';

export default function TravelPassportScreen() {
  const { palette } = useAppTheme();
  const router = useRouter();
  const pageRef = useRef<any>(null);
  const [stamps, setStamps] = useState<PassportStamp[]>([]);
  const [tripCount, setTripCount] = useState(0);
  const [sharing, setSharing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      Promise.all([listTrips(), listScrapbookEntries()]).then(([trips, snaps]) => {
        if (!active) return;
        setTripCount(trips.length);
        setStamps(buildPassportStamps(trips, snaps));
      });
      return () => {
        active = false;
      };
    }, [])
  );

  const handleSharePage = async () => {
    if (sharing || Platform.OS === 'web' || !pageRef.current) return;
    setSharing(true);
    try {
      const uri = await captureRef(pageRef, { format: 'png', quality: 0.92 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'image/png',
          dialogTitle: 'Share Travelmate Passport',
        });
      }
    } finally {
      setSharing(false);
    }
  };

  const pageBg = palette.mode === 'dark' ? '#121826' : '#FBF8F1';
  const stitchColor = palette.mode === 'dark' ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.14)';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]} edges={['top']}>
      <LiquidBackdrop />
      <View style={styles.header}>
        <BackButton fallbackHref="/(tabs)/settings" onPress={() => router.back()} />
        <Text style={[styles.headerTitle, { color: palette.ink }]}>Travelmate Passport</Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View
          ref={pageRef}
          collapsable={false}
          style={[
            styles.passportPage,
            {
              backgroundColor: pageBg,
              borderColor: stitchColor,
            },
          ]}
        >
          <View style={[styles.stitchInner, { borderColor: stitchColor }]}>
            <Text style={[styles.pageEyebrow, { color: palette.muted }]}>
              COLLECTED STAMPS • {stamps.length}
            </Text>

            {stamps.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={{ fontSize: 32 }}>🛂</Text>
                <Text style={[styles.emptyTitle, { color: palette.ink }]}>Blank Passport</Text>
                <Text style={[styles.emptySub, { color: palette.sub }]}>
                  Create a trip or snap a photo with a location to earn your first stamp!
                </Text>
              </View>
            ) : (
              <View style={styles.stampGrid}>
                {stamps.map((st) => {
                  const radius =
                    st.shape === 'circle'
                      ? 999
                      : st.shape === 'oval'
                      ? 42
                      : st.shape === 'pill'
                      ? 999
                      : 10;
                  return (
                    <View
                      key={st.id}
                      style={[
                        styles.stampOuter,
                        {
                          borderColor: st.inkColor,
                          borderRadius: radius,
                          transform: [{ rotate: st.rotationDeg }],
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.stampInner,
                          {
                            borderColor: st.inkColor,
                            borderRadius: Math.max(6, radius - 4),
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 16 }}>{st.icon}</Text>
                        <Text
                          style={[styles.stampTitle, { color: st.inkColor }]}
                          numberOfLines={1}
                        >
                          {st.title}
                        </Text>
                        <Text style={[styles.stampDate, { color: st.inkColor }]}>
                          {st.dateLabel}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </View>

        <GlassSurface variant="card" borderRadius={18} style={styles.footerBar}>
          <Text style={[styles.footerStats, { color: palette.ink }]}>
            {tripCount} Trips • {stamps.length} Stamps
          </Text>
          {Platform.OS !== 'web' ? (
            <Pressable
              disabled={sharing || stamps.length === 0}
              onPress={handleSharePage}
              style={[styles.shareBtn, { backgroundColor: palette.accentSoft }]}
            >
              <Text style={[styles.shareText, { color: palette.accent }]}>
                {sharing ? 'Saving...' : 'Share Page'}
              </Text>
            </Pressable>
          ) : null}
        </GlassSurface>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  headerTitle: { fontSize: 18, fontWeight: '800' },
  scroll: { padding: 16, gap: 14, paddingBottom: 40 },
  passportPage: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 10,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  stitchInner: {
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    padding: 16,
    gap: 16,
    minHeight: 320,
  },
  pageEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.6,
    textAlign: 'center',
  },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    gap: 8,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800' },
  emptySub: { fontSize: 13, textAlign: 'center', maxWidth: 240, lineHeight: 19 },
  stampGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-around',
    gap: 16,
    paddingVertical: 6,
  },
  stampOuter: {
    width: '44%',
    borderWidth: 2.2,
    padding: 3,
    opacity: 0.9,
  },
  stampInner: {
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 2,
  },
  stampTitle: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  stampDate: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1,
    opacity: 0.85,
  },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  footerStats: { fontSize: 13.5, fontWeight: '800' },
  shareBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  shareText: { fontSize: 12, fontWeight: '800' },
});
