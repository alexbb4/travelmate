import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { captureRef } from 'react-native-view-shot';

import {
  addTripDoc,
  addTripItineraryItem,
  addTripPackingItems,
  deleteTripDoc,
  deleteTripItineraryItem,
  deleteTripPackingItem,
  listTripDocs,
  listTripItineraryItems,
  listTripPackingItems,
  toggleTripItineraryItem,
  toggleTripPackingItem,
  updateTripNotes,
  type ScrapbookEntry,
  type Trip,
  type TripDoc,
  type TripItineraryItem,
  type TripPackingItem,
} from '@/db/repository';
import { formatMinorAmount } from '@/domain/currency';
import { GlassSurface } from '@/components/GlassSurface';
import { KeyboardAwareContainer } from '@/components/KeyboardAwareContainer';
import { saveFileToUserFolder, saveImageToGallery } from '@/services/media';
import { parseScrapbookMediaList } from '@/domain/scrapbookMedia';
import type { ExpenseRecord } from '@/domain/settlement';
import { computeCategorySpend, PACKING_TEMPLATES } from '@/domain/tripInsights';
import { pickDocMedia } from '@/services/media';
import { startVoiceDictation } from '@/services/voice';
import { useAppTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

type HubTab = 'plan' | 'pack' | 'vault' | 'notes' | 'spend' | 'export';

export function TripToolsHub({
  trip,
  expenses,
  linkedSnaps,
  includePhotosInPdf,
  onToggleIncludePhotosInPdf,
  onExportPdf,
  onExportCsv,
  pdfBusy,
  onError,
}: {
  trip: Trip;
  expenses: ExpenseRecord[];
  linkedSnaps: ScrapbookEntry[];
  includePhotosInPdf: boolean;
  onToggleIncludePhotosInPdf: () => void;
  onExportPdf: () => void;
  onExportCsv?: () => void;
  pdfBusy: boolean;
  onError: (title: string, message: string) => void;
}) {
  const { palette, themeSpec } = useAppTheme();
  const router = useRouter();
  const useGlass = themeSpec.surface.useBlur;
  const [tab, setTab] = useState<HubTab>('plan');

  // Itinerary state
  const [itinerary, setItinerary] = useState<TripItineraryItem[]>([]);
  const [activeDay, setActiveDay] = useState(1);
  const [stopTime, setStopTime] = useState('10:00');
  const [stopTitle, setStopTitle] = useState('');

  // Packing state
  const [packing, setPacking] = useState<TripPackingItem[]>([]);
  const [packInput, setPackInput] = useState('');

  // Docs Vault state
  const [docs, setDocs] = useState<TripDoc[]>([]);
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [docTitle, setDocTitle] = useState('');
  const [docRef, setDocRef] = useState('');
  const [previewDoc, setPreviewDoc] = useState<TripDoc | null>(null);

  // Collage state
  const collageRef = useRef<React.ComponentRef<typeof View>>(null);
  const [collageOffset, setCollageOffset] = useState(0);
  const [tripNotes, setTripNotes] = useState(trip.notes ?? '');
  const [notesSavedLabel, setNotesSavedLabel] = useState('');

  useEffect(() => {
    setTripNotes(trip.notes ?? '');
  }, [trip.id, trip.notes]);

  const handleSaveNotes = async (next: string) => {
    setTripNotes(next);
    await updateTripNotes(trip.id, next);
    setNotesSavedLabel('Auto-saved ✓');
  };
  const [collageBusy, setCollageBusy] = useState(false);

  const loadTools = useCallback(async () => {
    const [itn, pak, docRows] = await Promise.all([
      listTripItineraryItems(trip.id),
      listTripPackingItems(trip.id),
      listTripDocs(trip.id),
    ]);
    setItinerary(itn);
    setPacking(pak);
    setDocs(docRows);
  }, [trip.id]);

  useEffect(() => {
    loadTools();
  }, [loadTools]);

  // Itinerary derived
  const maxDay = useMemo(
    () => Math.max(3, ...itinerary.map((i) => i.dayNumber), activeDay),
    [itinerary, activeDay]
  );
  const dayStops = useMemo(
    () => itinerary.filter((i) => i.dayNumber === activeDay),
    [itinerary, activeDay]
  );

  // Packing derived
  const packedCount = packing.filter((p) => p.isPacked).length;
  const packPct = packing.length > 0 ? Math.round((packedCount / packing.length) * 100) : 0;

  // Spend derived
  const spendSlices = useMemo(
    () => computeCategorySpend(expenses, trip.defaultCurrency),
    [expenses, trip.defaultCurrency]
  );

  // Collage photos (all photos across linked snaps)
  const allTripPhotos = useMemo(() => {
    const list: { uri: string; title: string }[] = [];
    for (const s of linkedSnaps) {
      const photos = parseScrapbookMediaList(s);
      for (const p of photos) {
        list.push({ uri: p.uri, title: s.title });
      }
    }
    return list;
  }, [linkedSnaps]);

  const collagePhotos = useMemo(() => {
    if (allTripPhotos.length === 0) return [];
    const out: { uri: string; title: string }[] = [];
    const count = Math.min(4, allTripPhotos.length);
    for (let i = 0; i < count; i += 1) {
      out.push(allTripPhotos[(collageOffset + i) % allTripPhotos.length]);
    }
    return out;
  }, [allTripPhotos, collageOffset]);

  const handleAddStop = async () => {
    if (!stopTitle.trim()) return;
    await addTripItineraryItem({
      tripId: trip.id,
      dayNumber: activeDay,
      timeLabel: stopTime.trim() || '10:00',
      title: stopTitle,
    });
    setStopTitle('');
    await loadTools();
  };

  const handleAddPack = async () => {
    if (!packInput.trim()) return;
    await addTripPackingItems(trip.id, [packInput]);
    setPackInput('');
    await loadTools();
  };

  const handleImportDoc = async (source: 'camera' | 'gallery') => {
    try {
      const uri = await pickDocMedia(source);
      if (!uri) return;
      await addTripDoc({
        tripId: trip.id,
        title: docTitle.trim() || 'Travel Ticket / Doc',
        docType: 'ticket',
        referenceCode: docRef.trim() || null,
        fileUri: uri,
      });
      setDocTitle('');
      setDocRef('');
      setDocModalOpen(false);
      await loadTools();
    } catch (err) {
      onError('Document Error', err instanceof Error ? err.message : 'Unable to save document.');
    }
  };

  const handleShareCollage = async () => {
    if (!collageRef.current || collageBusy) return;
    try {
      setCollageBusy(true);
      const uri = await captureRef(collageRef as Parameters<typeof captureRef>[0], {
        format: 'png',
        quality: 1,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'image/png',
          dialogTitle: `${trip.title} 2×2 Collage`,
        });
      } else {
        onError('Collage Saved', `Saved 2×2 trip collage to ${uri}`);
      }
    } catch (err) {
      onError('Collage Error', err instanceof Error ? err.message : 'Unable to export collage.');
    } finally {
      setCollageBusy(false);
    }
  };

  const TABS: { id: HubTab; icon: string; label: string }[] = [
    { id: 'plan', icon: '🗓️', label: 'Plan' },
    { id: 'pack', icon: '🧳', label: 'Pack' },
    { id: 'vault', icon: '🪪', label: 'Vault' },
    { id: 'notes', icon: '📝', label: 'Notes' },
    { id: 'spend', icon: '📊', label: 'Spend' },
    { id: 'export', icon: '🎞️', label: 'Export' },
  ];

  return (
    <GlassSurface variant="card" borderRadius={18} style={styles.hubCard}>
      {/* Segmented 5-Tab Switcher */}
      <View style={[styles.segBar, { backgroundColor: useGlass ? palette.glassStrong : palette.tile }]}>
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <Pressable
              key={t.id}
              onPress={() => setTab(t.id)}
              style={[
                styles.segItem,
                active && { backgroundColor: palette.accent },
              ]}
            >
              <Text
                style={[
                  styles.segText,
                  { color: active ? palette.accentInk : palette.sub },
                ]}
                numberOfLines={1}
              >
                {t.icon} {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* TAB 1: DAY-BY-DAY ITINERARY */}
      {tab === 'plan' ? (
        <View style={styles.panel}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {Array.from({ length: maxDay }, (_, i) => i + 1).map((day) => {
              const active = activeDay === day;
              return (
                <Pressable
                  key={day}
                  onPress={() => setActiveDay(day)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: active ? palette.accentSoft : palette.tile,
                      borderColor: active ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <Text style={[styles.pillText, { color: active ? palette.accent : palette.ink }]}>
                    Day {day}
                  </Text>
                </Pressable>
              );
            })}
            <Pressable
              onPress={() => setActiveDay(maxDay + 1)}
              style={[styles.pill, { backgroundColor: palette.tile, borderColor: palette.border }]}
            >
              <Text style={[styles.pillText, { color: palette.sub }]}>+ Day</Text>
            </Pressable>
          </ScrollView>

          {dayStops.length === 0 ? (
            <Text style={[styles.emptyText, { color: palette.muted }]}>
              No stops planned for Day {activeDay} yet.
            </Text>
          ) : (
            dayStops.map((stop) => (
              <View
                key={stop.id}
                style={[styles.listRow, { borderBottomColor: palette.border }]}
              >
                <Pressable
                  onPress={async () => {
                    await toggleTripItineraryItem(stop.id, !stop.isDone);
                    await loadTools();
                  }}
                  style={[
                    styles.checkBox,
                    {
                      borderColor: stop.isDone ? palette.accent : palette.muted,
                      backgroundColor: stop.isDone ? palette.accent : 'transparent',
                    },
                  ]}
                >
                  {stop.isDone ? (
                    <Text style={{ color: palette.accentInk, fontSize: 11, fontWeight: '900' }}>✓</Text>
                  ) : null}
                </Pressable>
                <Text style={[styles.timeTag, { color: palette.accent }]}>{stop.timeLabel}</Text>
                <Text
                  style={[
                    styles.rowTitle,
                    { color: stop.isDone ? palette.muted : palette.ink },
                    stop.isDone && { textDecorationLine: 'line-through' },
                  ]}
                  numberOfLines={1}
                >
                  {stop.title}
                </Text>
                <Pressable
                  onPress={() =>
                    Linking.openURL(
                      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stop.title)}`
                    )
                  }
                  style={[styles.miniPill, { backgroundColor: palette.accentSoft }]}
                >
                  <Text style={[styles.miniPillText, { color: palette.accent }]}>📍 Map</Text>
                </Pressable>
                <Pressable
                  onPress={async () => {
                    await deleteTripItineraryItem(stop.id);
                    await loadTools();
                  }}
                  hitSlop={6}
                >
                  <Text style={{ color: palette.muted, fontSize: 12, fontWeight: '800' }}>✕</Text>
                </Pressable>
              </View>
            ))
          )}

          <View style={styles.addRow}>
            <TextInput
              value={stopTime}
              onChangeText={setStopTime}
              placeholder="09:30"
              placeholderTextColor={palette.muted}
              style={[styles.timeInput, { backgroundColor: palette.tile, color: palette.ink, borderColor: palette.border }]}
            />
            <TextInput
              value={stopTitle}
              onChangeText={setStopTitle}
              placeholder={`Add Day ${activeDay} place or cafe...`}
              placeholderTextColor={palette.muted}
              onSubmitEditing={handleAddStop}
              style={[styles.flexInput, { backgroundColor: palette.tile, color: palette.ink, borderColor: palette.border }]}
            />
            <Pressable onPress={handleAddStop} style={[styles.addBtn, { backgroundColor: palette.accent }]}>
              <Text style={[styles.addBtnText, { color: palette.accentInk }]}>Add</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* TAB 2: PACKING CHECKLIST */}
      {tab === 'pack' ? (
        <View style={styles.panel}>
          <View style={styles.betweenRow}>
            <Text style={[styles.sectionTitle, { color: palette.ink }]}>🧳 Packing Progress</Text>
            <Text style={[styles.progressLabel, { color: palette.accent }]}>
              {packedCount} / {packing.length} ({packPct}%)
            </Text>
          </View>
          <View style={[styles.progTrack, { backgroundColor: palette.tile }]}>
            <View style={[styles.progFill, { backgroundColor: palette.accent, width: `${packPct}%` }]} />
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {(Object.keys(PACKING_TEMPLATES) as (keyof typeof PACKING_TEMPLATES)[]).map((k) => {
              const tpl = PACKING_TEMPLATES[k];
              return (
                <Pressable
                  key={k}
                  onPress={async () => {
                    await addTripPackingItems(trip.id, tpl.items);
                    await loadTools();
                  }}
                  style={[styles.pill, { backgroundColor: palette.tile, borderColor: palette.border }]}
                >
                  <Text style={[styles.pillText, { color: palette.ink }]}>
                    + {tpl.emoji} {tpl.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {packing.map((item) => (
            <View key={item.id} style={[styles.listRow, { borderBottomColor: palette.border }]}>
              <Pressable
                onPress={async () => {
                  await toggleTripPackingItem(item.id, !item.isPacked);
                  await loadTools();
                }}
                style={[
                  styles.checkBox,
                  {
                    borderColor: item.isPacked ? palette.accent : palette.muted,
                    backgroundColor: item.isPacked ? palette.accent : 'transparent',
                  },
                ]}
              >
                {item.isPacked ? (
                  <Text style={{ color: palette.accentInk, fontSize: 11, fontWeight: '900' }}>✓</Text>
                ) : null}
              </Pressable>
              <Text
                style={[
                  styles.rowTitle,
                  { color: item.isPacked ? palette.muted : palette.ink },
                  item.isPacked && { textDecorationLine: 'line-through' },
                ]}
                numberOfLines={1}
              >
                {item.label}
              </Text>
              <Pressable
                onPress={async () => {
                  await deleteTripPackingItem(item.id);
                  await loadTools();
                }}
                hitSlop={6}
              >
                <Text style={{ color: palette.muted, fontSize: 12, fontWeight: '800' }}>✕</Text>
              </Pressable>
            </View>
          ))}

          <View style={styles.addRow}>
            <TextInput
              value={packInput}
              onChangeText={setPackInput}
              placeholder="Add item (e.g. Universal Adapter)..."
              placeholderTextColor={palette.muted}
              onSubmitEditing={handleAddPack}
              style={[styles.flexInput, { backgroundColor: palette.tile, color: palette.ink, borderColor: palette.border }]}
            />
            <Pressable onPress={handleAddPack} style={[styles.addBtn, { backgroundColor: palette.accent }]}>
              <Text style={[styles.addBtnText, { color: palette.accentInk }]}>Add</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* TAB 3: OFFLINE DOCS & TICKET VAULT */}
      {tab === 'vault' ? (
        <View style={styles.panel}>
          <View style={styles.betweenRow}>
            <Text style={[styles.sectionTitle, { color: palette.ink }]}>🪪 Offline Ticket &amp; Doc Vault</Text>
            <Pressable
              onPress={() => setDocModalOpen(true)}
              style={[styles.miniPill, { backgroundColor: palette.accent }]}
            >
              <Text style={[styles.miniPillText, { color: palette.accentInk }]}>+ Add Doc</Text>
            </Pressable>
          </View>

          {docs.length === 0 ? (
            <Text style={[styles.emptyText, { color: palette.muted }]}>
              Store boarding passes, hotel bookings, or IDs here for 1-tap offline access.
            </Text>
          ) : (
            docs.map((doc) => (
              <Pressable
                key={doc.id}
                onPress={() => setPreviewDoc(doc)}
                style={[
                  styles.ticketCard,
                  { backgroundColor: palette.tile, borderColor: palette.border },
                ]}
              >
                <Image source={{ uri: doc.fileUri }} style={styles.ticketThumb} resizeMode="cover" />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.rowTitle, { color: palette.ink }]} numberOfLines={1}>
                    🎟️ {doc.title}
                  </Text>
                  <Text style={{ color: palette.sub, fontSize: 11 }} numberOfLines={1}>
                    {doc.referenceCode ? `Ref: ${doc.referenceCode} • ` : ''}Tap to open full screen
                  </Text>
                </View>
                <Pressable
                  onPress={async (e) => {
                    e.stopPropagation();
                    await deleteTripDoc(doc.id);
                    await loadTools();
                  }}
                  hitSlop={8}
                >
                  <Text style={{ color: palette.danger, fontSize: 13, fontWeight: '800' }}>✕</Text>
                </Pressable>
              </Pressable>
            ))
          )}
        </View>
      ) : null}

      {/* TAB 4: CATEGORY SPEND BREAKDOWN */}
      {tab === 'spend' ? (
        <View style={styles.panel}>
          <Text style={[styles.sectionTitle, { color: palette.ink }]}>
            📊 Category Spend ({trip.defaultCurrency})
          </Text>
          {spendSlices.length === 0 ? (
            <Text style={[styles.emptyText, { color: palette.muted }]}>
              Log expenses in {trip.defaultCurrency} to see where the money went.
            </Text>
          ) : (
            <>
              <View style={styles.stackedBar}>
                {spendSlices.map((s) => (
                  <View
                    key={s.category}
                    style={{ flex: Math.max(1, s.percent), backgroundColor: s.color, height: '100%' }}
                  />
                ))}
              </View>
              {spendSlices.map((s) => (
                <View key={s.category} style={[styles.listRow, { borderBottomColor: palette.border }]}>
                  <View style={[styles.catDot, { backgroundColor: s.color }]} />
                  <Text style={[styles.rowTitle, { color: palette.ink }]}>
                    {s.category} <Text style={{ color: palette.muted }}>({s.count})</Text>
                  </Text>
                  <Text style={{ color: palette.ink, fontSize: 12, fontWeight: '800' }}>
                    {formatMinorAmount(s.amountMinor, trip.defaultCurrency)}{' '}
                    <Text style={{ color: palette.sub }}>({s.percent}%)</Text>
                  </Text>
                </View>
              ))}
            </>
          )}
        </View>
      ) : null}

      {/* TAB: TRIP NOTES / SCRATCHPAD */}
      {tab === 'notes' ? (
        <View style={styles.panel}>
          <View style={styles.betweenRow}>
            <Text style={[styles.sectionTitle, { color: palette.ink }]}>📝 Quick Notes</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {notesSavedLabel ? (
                <Text style={{ fontSize: 11, color: palette.muted, fontWeight: '600' }}>
                  {notesSavedLabel}
                </Text>
              ) : null}
              <Pressable
                onPress={() =>
                  startVoiceDictation({
                    onTranscript: (txt, isFinal) => {
                      if (!isFinal) return;
                      void handleSaveNotes(tripNotes.trim() ? `${tripNotes.trim()}\n${txt}` : txt);
                    },
                    onError: (msg) => onError('Voice Dictation', msg),
                  })
                }
                style={[styles.miniPill, { backgroundColor: palette.accentSoft }]}
              >
                <Text style={{ fontSize: 11, fontWeight: '800', color: palette.accent }}>
                  🎙️ Dictate
                </Text>
              </Pressable>
            </View>
          </View>
          <TextInput
            value={tripNotes}
            onChangeText={(txt) => void handleSaveNotes(txt)}
            placeholder={'• Villa Wi-Fi password\n• Driver phone number\n• Must-try cafés & tips'}
            placeholderTextColor={palette.muted}
            multiline
            textAlignVertical="top"
            style={{
              minHeight: 150,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: palette.border,
              backgroundColor: palette.tile,
              color: palette.ink,
              padding: 12,
              fontSize: 13.5,
              lineHeight: 20,
            }}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={() =>
                void handleSaveNotes(tripNotes ? `${tripNotes}\n• ` : '• ')
              }
              style={[styles.miniPill, { backgroundColor: palette.tile }]}
            >
              <Text style={{ fontSize: 11.5, fontWeight: '700', color: palette.ink }}>
                + Bullet
              </Text>
            </Pressable>
            <Pressable
              onPress={() =>
                void handleSaveNotes(
                  tripNotes ? `${tripNotes}\n• Contact: ` : '• Contact: '
                )
              }
              style={[styles.miniPill, { backgroundColor: palette.tile }]}
            >
              <Text style={{ fontSize: 11.5, fontWeight: '700', color: palette.ink }}>
                + Contact
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* TAB 5: FULL STORY PDF + 2x2 TRIP COLLAGE */}
      {tab === 'export' ? (
        <View style={styles.panel}>
          <Pressable
            onPress={onToggleIncludePhotosInPdf}
            style={[
              styles.pdfToggleRow,
              { backgroundColor: palette.tile, borderColor: palette.border },
            ]}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.rowTitle, { color: palette.ink }]}>
                📸 Include Scrapbook Photos in PDF
              </Text>
              <Text style={{ color: palette.sub, fontSize: 11 }}>
                Adds linked photos &amp; captions to your Story PDF
              </Text>
            </View>
            <View
              style={[
                styles.miniPill,
                { backgroundColor: includePhotosInPdf ? palette.accent : palette.card },
              ]}
            >
              <Text
                style={[
                  styles.miniPillText,
                  { color: includePhotosInPdf ? palette.accentInk : palette.sub },
                ]}
              >
                {includePhotosInPdf ? 'ON' : 'OFF'}
              </Text>
            </View>
          </Pressable>

          <Pressable
            disabled={pdfBusy}
            onPress={onExportPdf}
            style={[styles.primaryBtn, { backgroundColor: palette.ink }]}
          >
            <Text style={[styles.primaryBtnText, { color: palette.bg }]}>
              {pdfBusy ? 'Generating Story PDF...' : '📖 Export Full Trip Story PDF'}
            </Text>
          </Pressable>

          {onExportCsv ? (
            <Pressable
              onPress={onExportCsv}
              style={[
                styles.primaryBtn,
                {
                  backgroundColor: palette.accentSoft,
                  borderWidth: 1,
                  borderColor: palette.accent,
                },
              ]}
            >
              <Text style={[styles.primaryBtnText, { color: palette.accent }]}>
                📊 Export Bills CSV (Excel / Sheets)
              </Text>
            </Pressable>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={() =>
                router.push({ pathname: '/trip/[id]/receipt', params: { id: trip.id } } as any)
              }
              style={[
                styles.primaryBtn,
                {
                  flex: 1,
                  backgroundColor: palette.tile,
                  borderWidth: 1,
                  borderColor: palette.border,
                },
              ]}
            >
              <Text style={[styles.primaryBtnText, { color: palette.ink }]}>
                🧾 Trip Receipt
              </Text>
            </Pressable>
            <Pressable
              onPress={() =>
                router.push({ pathname: '/trip/[id]/palette', params: { id: trip.id } } as any)
              }
              style={[
                styles.primaryBtn,
                {
                  flex: 1,
                  backgroundColor: palette.tile,
                  borderWidth: 1,
                  borderColor: palette.border,
                },
              ]}
            >
              <Text style={[styles.primaryBtnText, { color: palette.ink }]}>
                🎨 Mood Palette
              </Text>
            </Pressable>
          </View>

          {/* 2x2 Auto Trip Collage Card */}
          <View style={styles.betweenRow}>
            <Text style={[styles.sectionTitle, { color: palette.ink }]}>
              🎞️ 2×2 Trip Collage Postcard
            </Text>
            {allTripPhotos.length > 4 ? (
              <Pressable
                onPress={() => setCollageOffset((o) => (o + 1) % allTripPhotos.length)}
                style={[styles.miniPill, { backgroundColor: palette.tile }]}
              >
                <Text style={[styles.miniPillText, { color: palette.ink }]}>🔀 Shuffle</Text>
              </Pressable>
            ) : null}
          </View>

          {collagePhotos.length === 0 ? (
            <Text style={[styles.emptyText, { color: palette.muted }]}>
              Link Scrapbook photos to this trip to auto-generate a 2×2 Collage PNG.
            </Text>
          ) : (
            <>
              <View
                ref={collageRef}
                collapsable={false}
                style={[
                  styles.collageCard,
                  { backgroundColor: '#111827', borderColor: palette.border },
                ]}
              >
                <View style={styles.collageGrid}>
                  {collagePhotos.map((p, idx) => (
                    <Image
                      key={`${p.uri}_${idx}`}
                      source={{ uri: p.uri }}
                      style={styles.collageImg}
                      resizeMode="cover"
                    />
                  ))}
                </View>
                <View style={styles.collageFooter}>
                  <Text style={styles.collageTitle}>
                    {trip.emoji} {trip.title}
                  </Text>
                  <Text style={styles.collageSub}>
                    {linkedSnaps.length} Memories • Made with Travelmate
                  </Text>
                </View>
              </View>

              <Pressable
                disabled={collageBusy}
                onPress={handleShareCollage}
                style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
              >
                <Text style={[styles.primaryBtnText, { color: palette.accentInk }]}>
                  {collageBusy ? 'Rendering Collage...' : '📤 Share 2×2 Collage PNG'}
                </Text>
              </Pressable>
            </>
          )}
        </View>
      ) : null}

      {/* Add Doc Modal */}
      <Modal
        visible={docModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDocModalOpen(false)}
      >
        <KeyboardAwareContainer>
        <View
          style={[
            styles.modalBackdrop,
            { backgroundColor: palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)' },
          ]}
        >
          <GlassSurface variant="modal" borderRadius={22} style={styles.modalCard}>
            <Text style={[styles.modalTitle, { color: palette.ink }]}>🪪 Add Offline Ticket / Doc</Text>
            <TextInput
              value={docTitle}
              onChangeText={setDocTitle}
              placeholder="Title (e.g. Flight 6E-204 / Zostel)"
              placeholderTextColor={palette.muted}
              style={[
                styles.modalInput,
                {
                  backgroundColor: palette.mode === 'dark' ? '#1E293B' : '#F1F5F9',
                  color: palette.ink,
                  borderColor: palette.mode === 'dark' ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)',
                },
              ]}
            />
            <TextInput
              value={docRef}
              onChangeText={setDocRef}
              placeholder="PNR / Reference # (optional)"
              placeholderTextColor={palette.muted}
              style={[
                styles.modalInput,
                {
                  backgroundColor: palette.mode === 'dark' ? '#1E293B' : '#F1F5F9',
                  color: palette.ink,
                  borderColor: palette.mode === 'dark' ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)',
                },
              ]}
            />
            <View style={styles.modalBtnRow}>
              <Pressable
                onPress={() => handleImportDoc('camera')}
                style={[styles.modalBtn, { backgroundColor: palette.warm }]}
              >
                <Text style={{ color: '#141413', fontWeight: '800', fontSize: 12 }}>📸 Camera</Text>
              </Pressable>
              <Pressable
                onPress={() => handleImportDoc('gallery')}
                style={[styles.modalBtn, { backgroundColor: palette.accent }]}
              >
                <Text style={{ color: palette.accentInk, fontWeight: '800', fontSize: 12 }}>🖼️ Gallery</Text>
              </Pressable>
            </View>
            <Pressable onPress={() => setDocModalOpen(false)} style={{ alignSelf: 'center', paddingTop: 4 }}>
              <Text style={{ color: palette.sub, fontWeight: '700', fontSize: 12 }}>Cancel</Text>
            </Pressable>
          </GlassSurface>
        </View>
        </KeyboardAwareContainer>
      </Modal>

      {/* Full-Screen Doc Preview Modal */}
      <Modal
        visible={Boolean(previewDoc)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewDoc(null)}
      >
        <View style={styles.docViewerBackdrop}>
          <View style={styles.docViewerTop}>
            <Text style={styles.docViewerTitle} numberOfLines={1}>
              {previewDoc?.title} {previewDoc?.referenceCode ? `• ${previewDoc.referenceCode}` : ''}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {previewDoc ? (
                <>
                  <Pressable
                    onPress={async () => {
                      try {
                        await saveImageToGallery(previewDoc.fileUri);
                        onError('Saved to Gallery', 'Document copied to Pictures/Travelmate.');
                      } catch (err) {
                        onError(
                          'Save Failed',
                          err instanceof Error ? err.message : 'Unable to save to Gallery.'
                        );
                      }
                    }}
                    style={[styles.miniPill, { backgroundColor: '#059669' }]}
                  >
                    <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12 }}>🖼️ Gallery</Text>
                  </Pressable>
                  <Pressable
                    onPress={async () => {
                      try {
                        const ok = await saveFileToUserFolder(
                          previewDoc.fileUri,
                          `${previewDoc.title.slice(0, 20)}_${Date.now()}.jpg`,
                          'image/jpeg'
                        );
                        if (ok) {
                          onError('Saved to Folder', 'Document exported to selected folder.');
                        }
                      } catch (err) {
                        onError(
                          'Save Failed',
                          err instanceof Error ? err.message : 'Unable to save file.'
                        );
                      }
                    }}
                    style={[styles.miniPill, { backgroundColor: 'rgba(255,255,255,0.2)' }]}
                  >
                    <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12 }}>📂 Folder</Text>
                  </Pressable>
                </>
              ) : null}
              <Pressable
                onPress={() => setPreviewDoc(null)}
                style={[styles.miniPill, { backgroundColor: 'rgba(255,255,255,0.2)' }]}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12 }}>✕ Close</Text>
              </Pressable>
            </View>
          </View>
          {previewDoc ? (
            <Image
              source={{ uri: previewDoc.fileUri }}
              style={styles.docViewerImg}
              resizeMode="contain"
            />
          ) : null}
        </View>
      </Modal>
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  hubCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 12,
    gap: 12,
  },
  segBar: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
    gap: 3,
  },
  segItem: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 2,
    borderRadius: 10,
    alignItems: 'center',
  },
  segText: { fontSize: 10.5, fontWeight: '800' },
  panel: { gap: 10 },
  chipRow: { gap: 6 },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  pillText: { fontSize: 11, fontWeight: '800' },
  emptyText: { fontSize: 12, textAlign: 'center', paddingVertical: 8 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  checkBox: {
    width: 19,
    height: 19,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeTag: { fontSize: 11, fontWeight: '800', minWidth: 38 },
  rowTitle: { flex: 1, minWidth: 0, fontSize: 12.5, fontWeight: '700' },
  miniPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: RADII.pill },
  miniPillText: { fontSize: 10.5, fontWeight: '800' },
  addRow: { flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 2 },
  timeInput: {
    width: 56,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 7,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  flexInput: {
    flex: 1,
    minWidth: 0,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 12,
  },
  addBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  addBtnText: { fontSize: 12, fontWeight: '800' },
  betweenRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 13, fontWeight: '800' },
  progressLabel: { fontSize: 12, fontWeight: '800' },
  progTrack: { height: 7, borderRadius: 999, overflow: 'hidden' },
  progFill: { height: '100%', borderRadius: 999 },
  ticketCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 9,
    borderRadius: 14,
    borderWidth: 1,
  },
  ticketThumb: { width: 42, height: 42, borderRadius: 8 },
  stackedBar: {
    height: 11,
    borderRadius: 999,
    overflow: 'hidden',
    flexDirection: 'row',
    gap: 2,
  },
  catDot: { width: 10, height: 10, borderRadius: 5 },
  pdfToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  primaryBtn: {
    paddingVertical: 12,
    borderRadius: RADII.tile,
    alignItems: 'center',
  },
  primaryBtnText: { fontSize: 12.5, fontWeight: '800' },
  collageCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  collageGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  collageImg: {
    width: '48.5%',
    height: 110,
    borderRadius: 10,
  },
  collageFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  collageTitle: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  collageSub: { color: '#94A3B8', fontSize: 10.5, fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  modalTitle: { fontSize: 15, fontWeight: '800' },
  modalInput: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
  },
  modalBtnRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  modalBtn: { flex: 1, paddingVertical: 11, borderRadius: 12, alignItems: 'center' },
  docViewerBackdrop: {
    flex: 1,
    backgroundColor: '#070A10',
    padding: 16,
    paddingTop: 42,
    gap: 12,
  },
  docViewerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  docViewerTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', flex: 1 },
  docViewerImg: { flex: 1, width: '100%' },
});
