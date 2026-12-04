import * as Print from 'expo-print';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmDialog, type ConfirmDialogState } from '@/components/ConfirmDialog';
import { TripSnapsModal } from '@/components/TripSnapsModal';
import {
  createSettlement,
  deleteSettlement,
  getTripById,
  getTripMembers,
  listPeople,
  listScrapbookEntries,
  listTrips,
  listTripExpenses,
  listTripSettlements,
  type Person,
  type ScrapbookEntry,
  type Trip,
} from '@/db/repository';
import { formatMinorAmount } from '@/domain/currency';
import { buildTripRecapHtml } from '@/domain/pdfReport';
import {
  summarizeTripByCurrency,
  type ExpenseRecord,
  type SettlementRecord,
  type SuggestedTransfer,
} from '@/domain/settlement';
import {
  buildMailtoUrl,
  buildWhatsAppUrl,
  formatEmailSummary,
  formatWhatsAppSummary,
} from '@/domain/shareFormatter';
import { getMemberBreakdown } from '@/domain/tripReconcile';
import { buildUpiPayUrl } from '@/domain/upi';
import { useAppTheme } from '@/theme/ThemeProvider';
import { useResponsive } from '@/theme/responsive';
import { RADII } from '@/theme/tokens';

export default function SettleUpScreen() {
  const { palette, ownerPersonId } = useAppTheme();
  const { formMaxWidth, horizontalPadding } = useResponsive();
  const router = useRouter();
  const { id: tripId } = useLocalSearchParams<{ id: string }>();

  const [trip, setTrip] = useState<Trip | null>(null);
  const [allTrips, setAllTrips] = useState<Trip[]>([]);
  const [allScrapbook, setAllScrapbook] = useState<ScrapbookEntry[]>([]);
  const [snapsModalOpen, setSnapsModalOpen] = useState(false);
  const [receiptPreview, setReceiptPreview] = useState<{ title: string; uri: string } | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [members, setMembers] = useState<Person[]>([]);
  const [allPeople, setAllPeople] = useState<Person[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [channel, setChannel] = useState<'whatsapp' | 'email'>('whatsapp');

  const loadData = useCallback(async () => {
    if (!tripId) return;
    const [t, m, allP, e, s, tripsList, snapsList] = await Promise.all([
      getTripById(tripId),
      getTripMembers(tripId),
      listPeople(),
      listTripExpenses(tripId),
      listTripSettlements(tripId),
      listTrips(),
      listScrapbookEntries(),
    ]);
    setTrip(t);
    setMembers(m);
    setAllPeople(allP);
    setExpenses(e);
    setSettlements(s);
    setAllTrips(tripsList);
    setAllScrapbook(snapsList);
  }, [tripId]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const peopleById = useMemo(() => {
    const map: Record<string, Person> = {};
    for (const p of allPeople) map[p.id] = p;
    for (const m of members) map[m.id] = m;
    return map;
  }, [allPeople, members]);

  const summaries = useMemo(
    () =>
      summarizeTripByCurrency({
        expenses,
        settlements,
        memberIds: members.map((m) => m.id),
        ownerPersonId,
      }),
    [expenses, settlements, members, ownerPersonId]
  );

  const whatsAppText = useMemo(
    () =>
      formatWhatsAppSummary({
        tripTitle: trip?.title ?? 'Trip',
        tripEmoji: trip?.emoji,
        summaries,
        peopleById,
      }),
    [trip, summaries, peopleById]
  );

  const emailSummary = useMemo(
    () =>
      formatEmailSummary({
        tripTitle: trip?.title ?? 'Trip',
        summaries,
        peopleById,
      }),
    [trip, summaries, peopleById]
  );

  const handleMarkPaid = (t: SuggestedTransfer) => {
    const fromName = peopleById[t.fromPersonId]?.name ?? t.fromPersonId;
    const toName = peopleById[t.toPersonId]?.name ?? t.toPersonId;
    const amt = formatMinorAmount(t.amountMinor, t.currencyCode);
    setConfirmDialog({
      title: 'Mark as Paid?',
      message: `Record settlement: ${fromName} → ${toName} (${amt})?`,
      confirmLabel: 'Mark Paid',
      onConfirm: async () => {
        if (!tripId) return;
        await createSettlement({
          tripId,
          fromPersonId: t.fromPersonId,
          toPersonId: t.toPersonId,
          amountMinor: t.amountMinor,
          currencyCode: t.currencyCode,
        });
        await loadData();
      },
    });
  };

  const handleUpiPay = async (t: SuggestedTransfer, upiUrl: string) => {
    try {
      await Linking.openURL(upiUrl);
    } catch {
      setConfirmDialog({
        title: 'UPI App Not Found',
        message: 'No UPI payment app is available on this device/browser.',
        hideCancel: true,
      });
    }
  };

  const handleUndoSettlement = (settlementId: string) => {
    setConfirmDialog({
      title: 'Remove Settlement?',
      message: 'This will restore the owed balance.',
      confirmLabel: 'Remove',
      destructive: true,
      onConfirm: async () => {
        await deleteSettlement(settlementId);
        await loadData();
      },
    });
  };

  const handleShareWhatsApp = async () => {
    setChannel('whatsapp');
    const url = buildWhatsAppUrl(whatsAppText);
    const supported = await Linking.canOpenURL(url);
    if (supported) {
      await Linking.openURL(url);
    } else {
      await Linking.openURL(
        `https://wa.me/?text=${encodeURIComponent(whatsAppText)}`
      ).catch(() => {
        setConfirmDialog({
          title: 'WhatsApp unavailable',
          message: 'Copy the preview text below to share.',
          hideCancel: true,
        });
      });
    }
  };

  const handleShareEmail = async () => {
    setChannel('email');
    const recipients = members
      .map((m) => m.email)
      .filter((e): e is string => Boolean(e));
    const url = buildMailtoUrl({
      recipients,
      subject: emailSummary.subject,
      body: emailSummary.body,
    });
    await Linking.openURL(url).catch(() => {
      setConfirmDialog({
        title: 'Email unavailable',
        message: 'No email client found on this device.',
        hideCancel: true,
      });
    });
  };

  const handleExportPdf = async () => {
    if (!trip || pdfBusy) return;
    setPdfBusy(true);
    try {
      const linkedSnaps = allScrapbook.filter((s) => s.tripId === trip.id);
      const dateLabel =
        trip.startDate || trip.endDate
          ? `${trip.startDate ?? ''} ${trip.endDate ? `– ${trip.endDate}` : ''}`.trim()
          : 'Ongoing trip';
      const html = buildTripRecapHtml({
        tripTitle: trip.title,
        tripEmoji: trip.emoji,
        dateLabel,
        summaries,
        expenses,
        settlements,
        peopleById,
        linkedSnaps,
      });

      if (Platform.OS === 'web') {
        await Print.printAsync({ html });
        return;
      }

      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: `${trip.title} Summary PDF`,
        });
      } else {
        setConfirmDialog({
          title: 'PDF Saved',
          message: `Generated summary PDF at ${uri}`,
          hideCancel: true,
        });
      }
    } catch (err) {
      setConfirmDialog({
        title: 'PDF Export Error',
        message: err instanceof Error ? err.message : 'Unable to generate PDF summary.',
        hideCancel: true,
      });
    } finally {
      setPdfBusy(false);
    }
  };

  const boundStyle = {
    width: '100%' as const,
    maxWidth: formMaxWidth,
    alignSelf: 'center' as const,
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <View style={[styles.topBar, boundStyle, { paddingHorizontal: horizontalPadding }]}>
        <Pressable
          onPress={() => router.back()}
          style={[styles.pillBtn, { backgroundColor: palette.tile }]}
        >
          <Text style={[styles.pillBtnText, { color: palette.ink }]}>← Wallet</Text>
        </Pressable>
        <Text style={[styles.headerTitle, { color: palette.ink }]} numberOfLines={1}>
          {trip ? `${trip.emoji} ${trip.title}` : 'Consolidated Settle'}
        </Text>
        <View style={styles.topRightActions}>
          <Pressable
            onPress={() =>
              router.push({ pathname: '/trip/create', params: { tripId } })
            }
            style={[styles.pillBtn, { backgroundColor: palette.tile }]}
          >
            <Text style={[styles.pillBtnText, { color: palette.ink }]}>✏️</Text>
          </Pressable>
          <Pressable
            onPress={() =>
              router.push({ pathname: '/expense/add', params: { tripId } })
            }
            style={[styles.pillBtn, { backgroundColor: palette.accentSoft }]}
          >
            <Text style={[styles.pillBtnText, { color: palette.accent }]}>+ Bill</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          boundStyle,
          { paddingHorizontal: horizontalPadding },
        ]}
      >
        {/* Per-currency Settlement Cards */}
        {summaries.length === 0 ? (
          <View
            style={[
              styles.card,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.emptyText, { color: palette.sub }]}>
              No expenses yet. Tap + Bill to add the first expense.
            </Text>
          </View>
        ) : (
          summaries.map((summary) => (
            <View
              key={summary.currencyCode}
              style={[
                styles.card,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <View style={styles.cardHeader}>
                <Text style={[styles.sectionLabel, { color: palette.muted }]}>
                  WHO PAYS WHOM • {summary.currencyCode}
                </Text>
                <Text style={[styles.totalText, { color: palette.ink }]}>
                  Total {formatMinorAmount(summary.totalSpendMinor, summary.currencyCode)}
                </Text>
              </View>

              {summary.transfers.length === 0 ? (
                <View style={[styles.settledBox, { backgroundColor: palette.accentSoft }]}>
                  <Text style={[styles.settledText, { color: palette.accent }]}>
                    All settled in {summary.currencyCode} ✓
                  </Text>
                </View>
              ) : (
                summary.transfers.map((t) => {
                  const fromName = peopleById[t.fromPersonId]?.name ?? t.fromPersonId;
                  const toPerson = peopleById[t.toPersonId];
                  const toName = toPerson?.name ?? t.toPersonId;
                  const upiUrl = buildUpiPayUrl({
                    upiId: toPerson?.upiId,
                    payeeName: toName,
                    amountMinor: t.amountMinor,
                    currencyCode: t.currencyCode,
                    note: `${trip?.title ?? 'Travelmate'} settlement`,
                  });
                  return (
                    <View
                      key={`${t.fromPersonId}-${t.toPersonId}-${t.currencyCode}`}
                      style={[styles.transferRow, { backgroundColor: palette.tile }]}
                    >
                      <View style={styles.transferInfo}>
                        <Text style={[styles.transferNames, { color: palette.ink }]}>
                          {fromName} → {toName}
                        </Text>
                        <Text style={[styles.transferAmount, { color: palette.accent }]}>
                          {formatMinorAmount(t.amountMinor, t.currencyCode)}
                        </Text>
                        {upiUrl && toPerson?.upiId ? (
                          <Text style={[styles.historySub, { color: palette.sub }]} numberOfLines={1}>
                            UPI: {toPerson.upiId}
                          </Text>
                        ) : null}
                      </View>
                      <View style={styles.transferActions}>
                        {upiUrl ? (
                          <Pressable
                            onPress={() => handleUpiPay(t, upiUrl)}
                            style={[styles.upiBtn, { backgroundColor: palette.warmSoft, borderColor: palette.warm }]}
                          >
                            <Text style={[styles.paidBtnText, { color: palette.warm }]}>
                              ⚡ UPI Pay
                            </Text>
                          </Pressable>
                        ) : null}
                        <Pressable
                          onPress={() => handleMarkPaid(t)}
                          style={[styles.paidBtn, { backgroundColor: palette.accent }]}
                        >
                          <Text style={[styles.paidBtnText, { color: palette.accentInk }]}>
                            Mark Paid
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          ))
        )}

        {/* Share Channels + Reminder */}
        <View style={styles.shareGrid}>
          <Pressable
            onPress={handleShareWhatsApp}
            style={[styles.shareBtn, { backgroundColor: '#16A34A' }]}
          >
            <Text style={styles.shareBtnTextWhite}>💬 Send WhatsApp</Text>
          </Pressable>
          <Pressable
            onPress={handleShareEmail}
            style={[styles.shareBtn, { backgroundColor: palette.ink }]}
          >
            <Text style={[styles.shareBtnText, { color: palette.bg }]}>
              ✉️ Send Email
            </Text>
          </Pressable>
        </View>

        <Pressable
          disabled={pdfBusy}
          onPress={handleExportPdf}
          style={[
            styles.reminderBtn,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.reminderText, { color: palette.ink }]}>
            {pdfBusy ? 'Generating PDF Recap...' : '📄 Export Printable PDF Trip Recap'}
          </Text>
        </Pressable>

        <Pressable
          onPress={() =>
            router.push({
              pathname: '/reminder',
              params: { targetType: 'settlement', targetId: tripId },
            })
          }
          style={[
            styles.reminderBtn,
            { backgroundColor: palette.warmSoft, borderColor: palette.warm },
          ]}
        >
          <Text style={[styles.reminderText, { color: palette.warm }]}>
            ⏰ Schedule Settlement Follow-Up Reminder
          </Text>
        </Pressable>

        {/* Linked Scrapbook Memories Shortcut */}
        {(() => {
          const tripSnapsCount = allScrapbook.filter((sc) => sc.tripId === tripId).length;
          return (
            <View
              style={[
                styles.card,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <View style={styles.cardHeader}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.sectionLabel, { color: palette.muted }]}>
                    TRIP MEMORIES ({tripSnapsCount})
                  </Text>
                  <Text style={[styles.historySub, { color: palette.sub }]}>
                    {tripSnapsCount === 0
                      ? 'No Scrapbook photos linked yet'
                      : `${tripSnapsCount} linked ${tripSnapsCount === 1 ? 'snap' : 'snaps'} in Memories`}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setSnapsModalOpen(true)}
                  style={[styles.paidBtn, { backgroundColor: palette.accentSoft }]}
                >
                  <Text style={[styles.paidBtnText, { color: palette.accent }]}>
                    📷 Link Snaps
                  </Text>
                </Pressable>
              </View>
            </View>
          );
        })()}

        {/* Share Slip Preview */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <View style={styles.cardHeader}>
            <Text style={[styles.cardTitle, { color: palette.ink }]}>
              {channel === 'whatsapp'
                ? 'WhatsApp Consolidated Slip'
                : 'Email Consolidated Slip'}
            </Text>
            <View style={styles.previewSwitch}>
              <Pressable onPress={() => setChannel('whatsapp')}>
                <Text
                  style={{
                    color: channel === 'whatsapp' ? palette.accent : palette.muted,
                    fontSize: 12,
                    fontWeight: '800',
                  }}
                >
                  WA
                </Text>
              </Pressable>
              <Pressable onPress={() => setChannel('email')}>
                <Text
                  style={{
                    color: channel === 'email' ? palette.accent : palette.muted,
                    fontSize: 12,
                    fontWeight: '800',
                  }}
                >
                  Email
                </Text>
              </Pressable>
            </View>
          </View>
          <View style={[styles.slipBox, { backgroundColor: palette.tile }]}>
            <Text style={[styles.slipText, { color: palette.sub }]}>
              {channel === 'whatsapp'
                ? whatsAppText
                : `Subject: ${emailSummary.subject}\n\n${emailSummary.body}`}
            </Text>
          </View>
        </View>

        {/* Recorded Settlements History */}
        {settlements.length > 0 ? (
          <View
            style={[
              styles.card,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.sectionLabel, { color: palette.muted }]}>
              RECORDED SETTLEMENTS ({settlements.length})
            </Text>
            {settlements.map((s) => (
              <View
                key={s.id}
                style={[styles.historyRow, { backgroundColor: palette.tile }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.historyTitle, { color: palette.ink }]}>
                    {peopleById[s.fromPersonId]?.name ?? s.fromPersonId} paid{' '}
                    {peopleById[s.toPersonId]?.name ?? s.toPersonId}
                  </Text>
                  <Text style={[styles.historySub, { color: palette.sub }]}>
                    {formatMinorAmount(s.amountMinor, s.currencyCode)} •{' '}
                    {new Date(s.settledAt).toLocaleDateString()}
                  </Text>
                </View>
                <Pressable onPress={() => handleUndoSettlement(s.id)}>
                  <Text style={[styles.undoLink, { color: palette.danger }]}>Undo</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        {/* Per-currency Member Breakdown (Paid − Share = Net) */}
        {summaries.map((summary) => {
          const rows = getMemberBreakdown(
            summary,
            members.map((m) => m.id)
          );
          if (rows.length === 0) return null;
          return (
            <View
              key={`bd_${summary.currencyCode}`}
              style={[
                styles.card,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <Text style={[styles.sectionLabel, { color: palette.muted }]}>
                MEMBER BREAKDOWN ({summary.currencyCode})
              </Text>
              {rows.map((r) => {
                const name = peopleById[r.personId]?.name ?? r.personId;
                const paid = formatMinorAmount(r.paidMinor, summary.currencyCode);
                const share = formatMinorAmount(r.shareMinor, summary.currencyCode);
                const settledStr =
                  r.settledNetMinor !== 0
                    ? ` • Settled ${formatMinorAmount(
                        r.settledNetMinor,
                        summary.currencyCode,
                        { signed: true }
                      )}`
                    : '';
                return (
                  <View
                    key={r.personId}
                    style={[styles.historyRow, { backgroundColor: palette.tile }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.historyTitle, { color: palette.ink }]}>
                        {name}
                      </Text>
                      <Text style={[styles.historySub, { color: palette.sub }]}>
                        Paid {paid} − Share {share}
                        {settledStr}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.breakdownNet,
                        {
                          color:
                            r.netMinor > 0
                              ? palette.accent
                              : r.netMinor < 0
                              ? palette.danger
                              : palette.muted,
                        },
                      ]}
                    >
                      {r.netMinor === 0
                        ? '₹0 ✓'
                        : formatMinorAmount(r.netMinor, summary.currencyCode, {
                            signed: true,
                          })}
                    </Text>
                  </View>
                );
              })}
            </View>
          );
        })}

        {/* Expense Log */}
        {expenses.length > 0 ? (
          <View
            style={[
              styles.card,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.sectionLabel, { color: palette.muted }]}>
              EXPENSES ({expenses.length}) • TAP TO EDIT
            </Text>
            {expenses.map((exp) => (
              <Pressable
                key={exp.id}
                onPress={() =>
                  router.push({
                    pathname: '/expense/add',
                    params: { tripId, expenseId: exp.id },
                  })
                }
                style={[styles.historyRow, { backgroundColor: palette.tile }]}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.historyTitle, { color: palette.ink }]}>
                    {exp.title} • {formatMinorAmount(exp.amountMinor, exp.currencyCode)}
                  </Text>
                  <Text style={[styles.historySub, { color: palette.sub }]}>
                    Paid by {peopleById[exp.paidByPersonId]?.name ?? exp.paidByPersonId} • Split{' '}
                    {exp.splits.length} of {members.length} ({exp.splitMode})
                  </Text>
                </View>
                {exp.receiptUri ? (
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      setReceiptPreview({ title: exp.title, uri: exp.receiptUri! });
                    }}
                    hitSlop={6}
                    style={[styles.receiptChip, { backgroundColor: palette.accentSoft }]}
                  >
                    <Text style={[styles.receiptChipText, { color: palette.accent }]}>🧾</Text>
                  </Pressable>
                ) : null}
                <Text style={[styles.editLink, { color: palette.accent }]}>Edit ▸</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>

      <TripSnapsModal
        visible={snapsModalOpen}
        trip={trip}
        allTrips={allTrips}
        entries={allScrapbook}
        onUpdated={loadData}
        onClose={() => setSnapsModalOpen(false)}
      />

      {/* Fullscreen Receipt Viewer Modal */}
      <Modal
        visible={Boolean(receiptPreview)}
        transparent
        animationType="fade"
        onRequestClose={() => setReceiptPreview(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setReceiptPreview(null)}>
          <Pressable
            style={[
              styles.receiptModalCard,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.cardHeader}>
              <Text style={[styles.cardTitle, { color: palette.ink }]} numberOfLines={1}>
                🧾 {receiptPreview?.title ?? 'Receipt'}
              </Text>
              <Pressable
                onPress={() => setReceiptPreview(null)}
                style={[styles.pillBtn, { backgroundColor: palette.tile }]}
              >
                <Text style={[styles.pillBtnText, { color: palette.ink }]}>Close</Text>
              </Pressable>
            </View>
            {receiptPreview ? (
              <Image
                source={{ uri: receiptPreview.uri }}
                style={styles.receiptFullImage}
                resizeMode="contain"
              />
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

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
    gap: 8,
  },
  pillBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: RADII.pill },
  pillBtnText: { fontSize: 12, fontWeight: '800' },
  topRightActions: { flexDirection: 'row', gap: 6 },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 15, fontWeight: '800' },
  scroll: { padding: 16, gap: 12 },
  card: { borderRadius: RADII.card, borderWidth: 1, padding: 14, gap: 10 },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  totalText: { fontSize: 12, fontWeight: '800' },
  emptyText: { fontSize: 13, textAlign: 'center', paddingVertical: 12 },
  settledBox: { padding: 12, borderRadius: RADII.tile, alignItems: 'center' },
  settledText: { fontSize: 13, fontWeight: '800' },
  transferRow: {
    padding: 12,
    borderRadius: RADII.tile,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  transferInfo: { flex: 1, minWidth: 145, gap: 2 },
  transferNames: { fontSize: 13, fontWeight: '800' },
  transferAmount: { fontSize: 15, fontWeight: '900', fontVariant: ['tabular-nums'] },
  transferActions: { flexDirection: 'row', gap: 6, flexShrink: 0, alignItems: 'center' },
  upiBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  paidBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADII.pill },
  paidBtnText: { fontSize: 12, fontWeight: '800' },
  shareGrid: { flexDirection: 'row', gap: 10 },
  shareBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: RADII.tile,
    alignItems: 'center',
  },
  shareBtnTextWhite: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  shareBtnText: { fontSize: 13, fontWeight: '800' },
  reminderBtn: {
    paddingVertical: 12,
    borderRadius: RADII.tile,
    borderWidth: 1,
    alignItems: 'center',
  },
  reminderText: { fontSize: 12, fontWeight: '800' },
  cardTitle: { fontSize: 13, fontWeight: '800' },
  previewSwitch: { flexDirection: 'row', gap: 12 },
  slipBox: { padding: 12, borderRadius: RADII.tile },
  slipText: { fontSize: 12, lineHeight: 18 },
  historyRow: {
    padding: 11,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  historyTitle: { fontSize: 13, fontWeight: '700' },
  historySub: { fontSize: 11, marginTop: 2 },
  undoLink: { fontSize: 12, fontWeight: '800' },
  editLink: { fontSize: 12, fontWeight: '800' },
  breakdownNet: { fontSize: 13, fontWeight: '900', fontVariant: ['tabular-nums'] },
  receiptChip: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: RADII.pill },
  receiptChipText: { fontSize: 12, fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 20,
  },
  receiptModalCard: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  receiptFullImage: {
    width: '100%',
    height: 360,
    borderRadius: 12,
    backgroundColor: '#1C1917',
  },
});
