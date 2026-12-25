import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Polygon } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';

import {
  getTripById,
  getTripMembers,
  listAllVisibleScrapbookEntries,
  listTripExpenses,
  listTripSettlements,
  type Trip,
} from '@/db/repository';
import { haversineKm } from '@/domain/mapPath';
import { buildTripReceiptSummary, type TripReceiptSummary } from '@/domain/receipt';
import { summarizeTripByCurrency } from '@/domain/settlement';

const BARCODE_WIDTHS = [3, 1, 5, 2, 3, 1, 4, 2, 2, 4, 1, 3, 5, 1, 2, 4, 2, 3, 1, 4, 2, 3];

export default function TripReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const receiptRef = useRef<any>(null);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [summary, setSummary] = useState<TripReceiptSummary | null>(null);
  const [sharing, setSharing] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const [t, members, expenses, settlements, allSnaps] = await Promise.all([
      getTripById(id),
      getTripMembers(id),
      listTripExpenses(id),
      listTripSettlements(id),
      listAllVisibleScrapbookEntries(),
    ]);
    if (!t) return;
    setTrip(t);

    const linked = allSnaps
      .filter((s) => s.tripId === id && s.latitude != null && s.longitude != null)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    let dist = 0;
    for (let i = 1; i < linked.length; i += 1) {
      dist += haversineKm(
        { latitude: linked[i - 1].latitude!, longitude: linked[i - 1].longitude! },
        { latitude: linked[i].latitude!, longitude: linked[i].longitude! }
      );
    }

    const summaries = summarizeTripByCurrency({
      expenses,
      settlements,
      memberIds: members.map((m) => m.id),
      ownerPersonId: 'self',
    });
    const isSettled = expenses.length > 0 && summaries.every((s) => s.isSettled);

    setSummary(
      buildTripReceiptSummary({
        tripTitle: t.title,
        currency: t.defaultCurrency,
        startDate: t.startDate,
        endDate: t.endDate,
        memberCount: members.length,
        stopsCount: linked.length,
        distanceKm: dist,
        isSettled,
        expenses,
      })
    );
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleShare = async () => {
    if (!receiptRef.current || Platform.OS === 'web') return;
    try {
      setSharing(true);
      const uri = await captureRef(receiptRef, { format: 'png', quality: 0.95 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: `${trip?.title ?? 'Trip'} Receipt` });
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>{'<'}</Text>
        </Pressable>
        <Text style={styles.title}>Trip Receipt</Text>
        <Pressable onPress={handleShare} disabled={sharing} style={styles.shareBtn}>
          <Text style={styles.shareText}>{sharing ? '...' : 'Share'}</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {summary ? (
          <View ref={receiptRef} collapsable={false} style={styles.receiptOuter}>
            <View style={styles.paper}>
              <Text style={styles.monoCenterBold}>*** TRAVELMATE RECEIPT ***</Text>
              <Text style={styles.monoCenterSub}>{summary.titleUpper}</Text>
              <Text style={styles.monoCenterSub}>{summary.dateRange}</Text>
              <Text style={styles.monoCenterSub}>
                {summary.stopsCount} STOPS | {summary.distanceKm} KM
              </Text>

              <Text style={styles.divider}>- - - - - - - - - - - - - - - -</Text>

              {summary.lineItems.length === 0 ? (
                <Text style={[styles.monoCenterSub, { paddingVertical: 14 }]}>No expenses recorded yet</Text>
              ) : (
                summary.lineItems.map((item) => (
                  <View key={item.id} style={styles.row}>
                    <Text style={styles.monoItem} numberOfLines={1}>
                      {item.dateShort}  {item.title}
                    </Text>
                    <Text style={styles.monoAmt}>{item.amountFormatted}</Text>
                  </View>
                ))
              )}

              <Text style={styles.divider}>- - - - - - - - - - - - - - - -</Text>

              <View style={styles.row}>
                <Text style={styles.monoMuted}>BIGGEST SPLURGE</Text>
                <Text style={styles.monoMuted} numberOfLines={1}>
                  {summary.biggestSplurgeTitle}
                </Text>
              </View>
              <View style={[styles.row, { marginTop: 6 }]}>
                <Text style={styles.monoTotal}>TOTAL</Text>
                <Text style={styles.monoTotal}>{summary.totalFormatted}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.monoMuted}>PER PERSON ({summary.memberCount})</Text>
                <Text style={styles.monoMuted}>{summary.perPersonFormatted}</Text>
              </View>

              {summary.isSettled ? (
                <View style={styles.stampWrap}>
                  <View style={styles.stamp}>
                    <Text style={styles.stampText}>SETTLED ✓</Text>
                  </View>
                </View>
              ) : null}

              <View style={styles.barcode}>
                {BARCODE_WIDTHS.map((w, i) => (
                  <View key={i} style={{ width: w, height: 34, backgroundColor: '#111827' }} />
                ))}
              </View>
              <Text style={styles.barcodeText}>{summary.barcodeText}</Text>
            </View>

            {/* Zigzag torn bottom edge */}
            <Svg width="100%" height={14} viewBox="0 0 320 14" preserveAspectRatio="none">
              <Polygon
                points="0,0 320,0 320,14 304,0 288,14 272,0 256,14 240,0 224,14 208,0 192,14 176,0 160,14 144,0 128,14 112,0 96,14 80,0 64,14 48,0 32,14 16,0 0,14"
                fill="#FBF8F1"
              />
            </Svg>
          </View>
        ) : (
          <Text style={{ color: '#94A3B8', textAlign: 'center', marginTop: 40 }}>Loading receipt…</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const MONO = Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' });

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#1E293B' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backText: { fontSize: 18, fontWeight: '800', color: '#FFFFFF' },
  title: { fontSize: 18, fontWeight: '900', color: '#FFFFFF' },
  shareBtn: { backgroundColor: '#059669', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  shareText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
  scroll: { padding: 20, paddingBottom: 48, alignItems: 'center' },
  receiptOuter: { width: '100%', maxWidth: 340, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 18, elevation: 10 },
  paper: { backgroundColor: '#FBF8F1', paddingHorizontal: 18, paddingTop: 22, paddingBottom: 16, borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  monoCenterBold: { fontFamily: MONO, fontSize: 13.5, fontWeight: '900', textAlign: 'center', color: '#111827', letterSpacing: 0.6 },
  monoCenterSub: { fontFamily: MONO, fontSize: 11, textAlign: 'center', color: '#4B5563', marginTop: 2 },
  divider: { fontFamily: MONO, fontSize: 11, textAlign: 'center', color: '#9CA3AF', marginVertical: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 },
  monoItem: { fontFamily: MONO, fontSize: 11.5, color: '#1F2937', flex: 1 },
  monoAmt: { fontFamily: MONO, fontSize: 11.5, color: '#111827', fontWeight: '700' },
  monoMuted: { fontFamily: MONO, fontSize: 11, color: '#4B5563' },
  monoTotal: { fontFamily: MONO, fontSize: 14, fontWeight: '900', color: '#111827' },
  stampWrap: { alignItems: 'center', marginVertical: 14 },
  stamp: { borderWidth: 2.5, borderColor: '#059669', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 6, transform: [{ rotate: '-10deg' }] },
  stampText: { fontFamily: MONO, fontSize: 13, fontWeight: '900', color: '#059669', letterSpacing: 2 },
  barcode: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end', gap: 3, marginTop: 14 },
  barcodeText: { fontFamily: MONO, fontSize: 10.5, textAlign: 'center', color: '#6B7280', marginTop: 6 },
});
