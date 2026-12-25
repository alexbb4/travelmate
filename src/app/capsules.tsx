import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LiquidBackdrop } from '@/components/LiquidBackdrop';
import {
  listAllVisibleScrapbookEntries,
  listTimeCapsuleEntries,
  setScrapbookUnlockAt,
  type ScrapbookEntry,
} from '@/db/repository';
import { computePresetUnlockIso, getTimeCapsuleStatus } from '@/domain/timeCapsule';
import { useAppTheme } from '@/theme/ThemeProvider';

export default function TimeCapsulesScreen() {
  const { palette } = useAppTheme();
  const router = useRouter();
  const [capsules, setCapsules] = useState<ScrapbookEntry[]>([]);
  const [allEntries, setAllEntries] = useState<ScrapbookEntry[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<'30d' | '90d' | '1y'>('30d');

  const load = useCallback(async () => {
    const [capRows, allRows] = await Promise.all([
      listTimeCapsuleEntries(),
      listAllVisibleScrapbookEntries(),
    ]);
    setCapsules(capRows);
    setAllEntries(allRows.filter((e) => !e.unlockAt));
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const handleSeal = async (entryId: string) => {
    const unlockAt = computePresetUnlockIso(selectedPreset);
    await setScrapbookUnlockAt(entryId, unlockAt);
    setPickerOpen(false);
    await load();
  };

  const handleUnseal = async (entry: ScrapbookEntry) => {
    await setScrapbookUnlockAt(entry.id, null);
    await load();
    router.push({ pathname: '/scrapbook/view/[id]', params: { id: entry.id } });
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]} edges={['top']}>
      <LiquidBackdrop />
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={[styles.backBtn, { backgroundColor: palette.card, borderColor: palette.border }]}
        >
          <Text style={[styles.backText, { color: palette.ink }]}>{'<'}</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.ink }]}>Time Capsules</Text>
          <Text style={[styles.sub, { color: palette.sub }]}>
            Sealed memories waiting for their unlock day
          </Text>
        </View>
        <Pressable
          onPress={() => setPickerOpen(true)}
          style={[styles.sealCta, { backgroundColor: palette.accent }]}
        >
          <Text style={[styles.sealCtaText, { color: palette.accentInk }]}>+ Seal</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {capsules.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <Text style={{ fontSize: 38 }}>💌</Text>
            <Text style={[styles.emptyTitle, { color: palette.ink }]}>No sealed capsules yet</Text>
            <Text style={[styles.emptySub, { color: palette.sub }]}>
              Seal a favorite snap or note for 30 days, 90 days, or 1 year and surprise your future self.
            </Text>
            <Pressable
              onPress={() => setPickerOpen(true)}
              style={[styles.emptyBtn, { backgroundColor: palette.accent }]}
            >
              <Text style={{ color: palette.accentInk, fontWeight: '800', fontSize: 13 }}>
                Seal Your First Capsule
              </Text>
            </Pressable>
          </View>
        ) : (
          capsules.map((entry) => {
            const st = getTimeCapsuleStatus(entry.unlockAt);
            const isSealed = st?.isSealed ?? false;
            return (
              <View
                key={entry.id}
                style={[
                  styles.capsuleCard,
                  {
                    backgroundColor: isSealed ? '#FAF3E7' : palette.card,
                    borderColor: isSealed ? '#E5C590' : '#10B981',
                  },
                ]}
              >
                <View style={styles.previewWrap}>
                  {entry.imageUri ? (
                    <Image
                      source={{ uri: entry.imageUri }}
                      style={styles.previewImg}
                      blurRadius={isSealed ? 22 : 0}
                    />
                  ) : (
                    <View style={[styles.previewImg, { backgroundColor: '#1E293B' }]} />
                  )}
                  {isSealed ? (
                    <View style={styles.sealOverlay}>
                      <View style={styles.waxSeal}>
                        <Text style={{ color: '#FFF', fontSize: 22, fontWeight: '900' }}>✦</Text>
                      </View>
                      <Text style={styles.sealStampText}>
                        SEALED UNTIL {st?.unlockDateFormatted.toUpperCase()}
                      </Text>
                      <View style={styles.countdownPill}>
                        <Text style={styles.countdownText}>🔒 {st?.countdownLabel}</Text>
                      </View>
                    </View>
                  ) : (
                    <View style={styles.unlockedBadge}>
                      <Text style={styles.unlockedBadgeText}>✨ Unlocked Today!</Text>
                    </View>
                  )}
                </View>

                <View style={styles.cardFoot}>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[styles.entryTitle, { color: isSealed ? '#1F2937' : palette.ink }]}
                      numberOfLines={1}
                    >
                      {isSealed ? 'Sealed Memory' : entry.title}
                    </Text>
                    <Text style={{ fontSize: 12, color: isSealed ? '#78350F' : palette.sub }}>
                      {isSealed ? 'Break seal early or wait for unlock date' : entry.locationLabel || 'Ready to read'}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => handleUnseal(entry)}
                    style={[
                      styles.actionBtn,
                      { backgroundColor: isSealed ? '#FEF3C7' : '#059669' },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '800',
                        color: isSealed ? '#92400E' : '#FFFFFF',
                      }}
                    >
                      {isSealed ? 'Open Early' : 'Break Seal'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      <Modal visible={pickerOpen} transparent animationType="slide" onRequestClose={() => setPickerOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <View style={styles.modalHead}>
              <Text style={[styles.modalTitle, { color: palette.ink }]}>Seal a Memory</Text>
              <Pressable onPress={() => setPickerOpen(false)}>
                <Text style={{ fontSize: 16, fontWeight: '800', color: palette.sub }}>✕</Text>
              </Pressable>
            </View>
            <View style={styles.presetRow}>
              {(
                [
                  { id: '30d', label: '30 Days' },
                  { id: '90d', label: '90 Days' },
                  { id: '1y', label: '1 Year' },
                ] as const
              ).map((p) => {
                const active = selectedPreset === p.id;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => setSelectedPreset(p.id)}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: active ? palette.accent : palette.tile,
                        borderColor: active ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '800', color: active ? palette.accentInk : palette.ink }}>
                      {p.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <ScrollView style={{ maxHeight: 320 }}>
              {allEntries.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => handleSeal(item.id)}
                  style={[styles.pickRow, { borderBottomColor: palette.border }]}
                >
                  {item.imageUri ? (
                    <Image source={{ uri: item.imageUri }} style={styles.pickThumb} />
                  ) : (
                    <View style={[styles.pickThumb, { backgroundColor: palette.tile }]} />
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13.5, fontWeight: '700', color: palette.ink }} numberOfLines={1}>
                      {item.title}
                    </Text>
                    <Text style={{ fontSize: 11.5, color: palette.sub }}>
                      {item.locationLabel || item.createdAt.slice(0, 10)}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: '#B91C1C' }}>Seal</Text>
                </Pressable>
              ))}
              {allEntries.length === 0 ? (
                <Text style={{ textAlign: 'center', color: palette.sub, paddingVertical: 20 }}>
                  No unsealed memories available.
                </Text>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  backBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  backText: { fontSize: 18, fontWeight: '800' },
  title: { fontSize: 20, fontWeight: '900' },
  sub: { fontSize: 12, marginTop: 1 },
  sealCta: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  sealCtaText: { fontSize: 12.5, fontWeight: '800' },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  emptyCard: { borderRadius: 20, borderWidth: 1, padding: 28, alignItems: 'center', gap: 10 },
  emptyTitle: { fontSize: 16, fontWeight: '800' },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  emptyBtn: { marginTop: 6, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999 },
  capsuleCard: { borderRadius: 20, borderWidth: 1.5, overflow: 'hidden' },
  previewWrap: { height: 180, position: 'relative' },
  previewImg: { width: '100%', height: '100%' },
  sealOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(246, 236, 217, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  waxSeal: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#B91C1C',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#7F1D1D',
    shadowOpacity: 0.45,
    shadowRadius: 10,
    elevation: 6,
  },
  sealStampText: { fontSize: 11, fontWeight: '900', color: '#78350F', letterSpacing: 1 },
  countdownPill: { backgroundColor: 'rgba(15,23,42,0.78)', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999 },
  countdownText: { color: '#FFF', fontSize: 11.5, fontWeight: '800' },
  unlockedBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: '#059669',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  unlockedBadgeText: { color: '#FFF', fontSize: 11.5, fontWeight: '800' },
  cardFoot: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 10 },
  entryTitle: { fontSize: 15, fontWeight: '800' },
  actionBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    padding: 18,
    paddingBottom: 28,
    maxHeight: '88%',
    gap: 12,
  },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 17, fontWeight: '900' },
  presetRow: { flexDirection: 'row', gap: 8 },
  presetChip: { flex: 1, paddingVertical: 9, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  pickThumb: { width: 42, height: 42, borderRadius: 10 },
});
