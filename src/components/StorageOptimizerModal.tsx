import { File } from 'expo-file-system';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ConfirmDialog, type ConfirmDialogState } from '@/components/ConfirmDialog';
import { GlassSurface } from '@/components/GlassSurface';
import {
  listScrapbookEntries,
  listTripDocs,
  listTripExpenses,
  listTrips,
} from '@/db/repository';
import {
  cleanOrphanMediaFiles,
  exportAllPhotosToGallery,
  getDetailedStorageReport,
  type DetailedStorageReport,
} from '@/services/media';
import { useAppTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

interface StorageOptimizerModalProps {
  visible: boolean;
  onClose: () => void;
  onChanged: () => void;
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function StorageOptimizerModal({
  visible,
  onClose,
  onChanged,
}: StorageOptimizerModalProps) {
  const { palette } = useAppTheme();
  const isDark = palette.mode === 'dark';
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<DetailedStorageReport | null>(null);
  const [photoUris, setPhotoUris] = useState<string[]>([]);
  const [oversizedCount, setOversizedCount] = useState(0);
  const [duplicateSizeCount, setDuplicateSizeCount] = useState(0);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const [entries, trips] = await Promise.all([listScrapbookEntries(), listTrips()]);
      const [docsNested, expNested] = await Promise.all([
        Promise.all(trips.map((t) => listTripDocs(t.id))),
        Promise.all(trips.map((t) => listTripExpenses(t.id))),
      ]);
      const docs = docsNested.flat().map((d) => ({ tripId: d.tripId, uri: d.fileUri }));
      const expenses = expNested.flat();
      const uris: string[] = [];
      for (const e of entries) {
        if (e.imageUri) uris.push(e.imageUri);
      }
      setPhotoUris(uris);
      if (Platform.OS !== 'web') {
        let over = 0;
        const sizeSeen = new Map<number, number>();
        for (const u of uris) {
          try {
            const f = new File(u);
            const sz = f.size ?? 0;
            if (sz > 3 * 1024 * 1024) over += 1;
            if (sz > 0) sizeSeen.set(sz, (sizeSeen.get(sz) ?? 0) + 1);
          } catch {
            // Skip unreadable URIs cleanly.
          }
        }
        let dupes = 0;
        for (const c of sizeSeen.values()) {
          if (c > 1) dupes += c - 1;
        }
        setOversizedCount(over);
        setDuplicateSizeCount(dupes);
      } else {
        setOversizedCount(0);
        setDuplicateSizeCount(0);
      }
      const next = await getDetailedStorageReport({ entries, trips, docs, expenses });
      setReport(next);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible) loadReport();
  }, [visible, loadReport]);

  const tileBg = isDark ? '#1E293B' : '#F1F5F9';
  const total = Math.max(1, report?.totalBytes ?? 1);
  const photoPct = Math.round(((report?.photosBytes ?? 0) / total) * 100);
  const voicePct = Math.round(((report?.voiceDocsBytes ?? 0) / total) * 100);
  const orphanPct = Math.max(0, 100 - photoPct - voicePct);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[
          styles.backdrop,
          { backgroundColor: isDark ? 'rgba(2, 6, 16, 0.72)' : 'rgba(15, 23, 42, 0.48)' },
        ]}
        onPress={onClose}
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={{ width: '100%', maxWidth: 480, alignSelf: 'center' }}
        >
          <GlassSurface variant="modal" borderRadius={24} style={styles.card}>
            <Text style={[styles.title, { color: palette.ink }]}>Smart Storage & Optimizer</Text>

            {loading || !report ? (
              <View style={styles.center}>
                <ActivityIndicator color={palette.accent} />
                <Text style={[styles.sub, { color: palette.sub }]}>Scanning internal media…</Text>
              </View>
            ) : (
              <ScrollView style={{ maxHeight: 480 }} contentContainerStyle={{ gap: 12 }}>
                {/* Summary & Segmented Bar */}
                <View style={[styles.summaryBox, { backgroundColor: tileBg }]}>
                  <Text style={[styles.bigMb, { color: palette.ink }]}>
                    {formatMb(report.totalBytes)}{' '}
                    <Text style={[styles.bigSub, { color: palette.sub }]}>
                      used • {report.fileCount} files
                    </Text>
                  </Text>
                  <View style={styles.segBar}>
                    {photoPct > 0 ? (
                      <View style={{ flex: photoPct, backgroundColor: '#10B981' }} />
                    ) : null}
                    {voicePct > 0 ? (
                      <View style={{ flex: voicePct, backgroundColor: '#3B82F6' }} />
                    ) : null}
                    {orphanPct > 0 ? (
                      <View style={{ flex: orphanPct, backgroundColor: '#F59E0B' }} />
                    ) : null}
                  </View>
                  <View style={styles.legendRow}>
                    <Text style={[styles.legendItem, { color: palette.sub }]}>
                      🟢 Photos {formatMb(report.photosBytes)}
                    </Text>
                    <Text style={[styles.legendItem, { color: palette.sub }]}>
                      🔵 Voice/Docs {formatMb(report.voiceDocsBytes)}
                    </Text>
                    <Text style={[styles.legendItem, { color: palette.sub }]}>
                      🟠 Cache {formatMb(report.orphanBytes)}
                    </Text>
                  </View>
                </View>

                {/* Smart Cleanup Hints */}
                {oversizedCount > 0 || duplicateSizeCount > 0 ? (
                  <View style={[styles.summaryBox, { backgroundColor: palette.warmSoft }]}>
                    <Text style={[styles.secLabel, { color: palette.warm }]}>
                      SMART CLEANUP HINTS
                    </Text>
                    {oversizedCount > 0 ? (
                      <Text style={[styles.legendItem, { color: palette.ink }]}>
                        • {oversizedCount} oversized {oversizedCount === 1 ? 'photo' : 'photos'} (&gt; 3 MB)
                      </Text>
                    ) : null}
                    {duplicateSizeCount > 0 ? (
                      <Text style={[styles.legendItem, { color: palette.ink }]}>
                        • {duplicateSizeCount} possible duplicate {duplicateSizeCount === 1 ? 'copy' : 'copies'} (matching file size)
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                {/* Storage By Trip */}
                <Text style={[styles.secLabel, { color: palette.muted }]}>STORAGE BY TRIP</Text>
                <View style={{ gap: 6 }}>
                  {report.byTrip.length === 0 ? (
                    <Text style={[styles.sub, { color: palette.muted }]}>
                      No stored trip media yet.
                    </Text>
                  ) : (
                    report.byTrip.map((row) => (
                      <View
                        key={row.tripId}
                        style={[styles.tripRow, { backgroundColor: tileBg }]}
                      >
                        <Text style={[styles.tripName, { color: palette.ink }]} numberOfLines={1}>
                          {row.emoji} {row.title}
                        </Text>
                        <Text style={[styles.tripMeta, { color: palette.sub }]}>
                          {formatMb(row.bytes)} • {row.fileCount} items
                        </Text>
                      </View>
                    ))
                  )}
                </View>

                {/* Safe 1-Tap Actions */}
                <Pressable
                  disabled={busy || report.orphanUris.length === 0}
                  onPress={() => {
                    setConfirmDialog({
                      title: 'Clean Unused Cache?',
                      message: `Delete ${report.orphanUris.length} unreferenced temp file(s) (${formatMb(report.orphanBytes)})? Saved memories and receipts will not be touched.`,
                      confirmLabel: 'Clean Cache',
                      onConfirm: async () => {
                        setBusy(true);
                        try {
                          const res = await cleanOrphanMediaFiles(report.orphanUris);
                          await loadReport();
                          onChanged();
                          setConfirmDialog({
                            title: 'Cache Cleaned',
                            message: `Removed ${res.deletedCount} file(s), freeing ${formatMb(res.freedBytes)}.`,
                            hideCancel: true,
                          });
                        } finally {
                          setBusy(false);
                        }
                      },
                    });
                  }}
                  style={[
                    styles.actionCard,
                    {
                      backgroundColor: palette.warmSoft,
                      borderColor: palette.warm,
                      opacity: report.orphanUris.length === 0 ? 0.55 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.actionTitle, { color: palette.ink }]}>
                    🧹 Clean Unused Cache ({formatMb(report.orphanBytes)})
                  </Text>
                  <Text style={[styles.actionSub, { color: palette.sub }]}>
                    {report.orphanUris.length > 0
                      ? `Removes ${report.orphanUris.length} orphaned temp file(s) safely`
                      : 'No unused cache files found'}
                  </Text>
                </Pressable>

                <Pressable
                  disabled={busy || photoUris.length === 0}
                  onPress={() => {
                    setConfirmDialog({
                      title: 'Save Originals to Gallery?',
                      message: `Export ${photoUris.length} photo(s) to your device Gallery?`,
                      confirmLabel: 'Export Photos',
                      onConfirm: async () => {
                        setBusy(true);
                        try {
                          const res = await exportAllPhotosToGallery(photoUris);
                          setConfirmDialog({
                            title: 'Gallery Export Complete',
                            message: `Saved ${res.savedCount} photo(s) to Device Gallery${
                              res.failedCount > 0 ? ` (${res.failedCount} skipped)` : ''
                            }.`,
                            hideCancel: true,
                          });
                        } finally {
                          setBusy(false);
                        }
                      },
                    });
                  }}
                  style={[
                    styles.actionCard,
                    {
                      backgroundColor: palette.accentSoft,
                      borderColor: palette.accent,
                      opacity: photoUris.length === 0 ? 0.55 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.actionTitle, { color: palette.ink }]}>
                    🖼️ Save Originals to Device Gallery ({photoUris.length})
                  </Text>
                  <Text style={[styles.actionSub, { color: palette.sub }]}>
                    Exports full-res photos to your phone Gallery
                  </Text>
                </Pressable>
              </ScrollView>
            )}

            <Pressable onPress={onClose} style={[styles.closeBtn, { backgroundColor: tileBg }]}>
              <Text style={[styles.closeText, { color: palette.ink }]}>Close</Text>
            </Pressable>
          </GlassSurface>
        </Pressable>
      </Pressable>
      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: 18 },
  card: { padding: 18, gap: 12 },
  title: { fontSize: 17, fontWeight: '900' },
  center: { paddingVertical: 28, alignItems: 'center', gap: 8 },
  sub: { fontSize: 12, fontWeight: '600' },
  summaryBox: { borderRadius: 14, padding: 12, gap: 8 },
  bigMb: { fontSize: 20, fontWeight: '900' },
  bigSub: { fontSize: 13, fontWeight: '600' },
  segBar: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    flexDirection: 'row',
    backgroundColor: 'rgba(148,163,184,0.22)',
  },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  legendItem: { fontSize: 11, fontWeight: '700' },
  secLabel: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.7 },
  tripRow: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  tripName: { fontSize: 13, fontWeight: '700', flex: 1 },
  tripMeta: { fontSize: 11.5, fontWeight: '700' },
  actionCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 2,
  },
  actionTitle: { fontSize: 13, fontWeight: '800' },
  actionSub: { fontSize: 11.5, fontWeight: '600' },
  closeBtn: { borderRadius: RADII.pill, paddingVertical: 12, alignItems: 'center' },
  closeText: { fontSize: 13, fontWeight: '800' },
});
