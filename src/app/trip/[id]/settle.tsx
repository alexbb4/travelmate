import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmDialog, type ConfirmDialogState } from '@/components/ConfirmDialog';
import { GlassSurface } from '@/components/GlassSurface';
import { KeyboardAwareContainer } from '@/components/KeyboardAwareContainer';
import { LiquidBackdrop } from '@/components/LiquidBackdrop';
import { PersonAvatar } from '@/components/PersonAvatar';
import { TripMembersModal } from '@/components/TripMembersModal';
import { BackButton } from '@/components/BackButton';
import { TripRecapModal } from '@/components/TripRecapModal';
import { TripSnapsModal } from '@/components/TripSnapsModal';
import { TripToolsHub } from '@/components/TripToolsHub';
import { saveFileToUserFolder, saveImageToGallery, toPortableImageUri } from '@/services/media';
import { parseScrapbookMediaList } from '@/domain/scrapbookMedia';
import { computeBudgetStatus } from '@/domain/tripInsights';
import {
  createSettlement,
  deleteExpense,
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
import { buildTripBillsCsv } from '@/domain/csvExport';
import { filterExpenses, groupExpensesByDay } from '@/domain/billsFilter';
import { formatMinorAmount, fromMinorUnits, getCurrencyInfo, toMinorUnits } from '@/domain/currency';
import { buildTripRecapHtml, selectPdfHighlightSnaps } from '@/domain/pdfReport';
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
  const { palette, themeSpec, ownerPersonId } = useAppTheme();
  const { formMaxWidth, horizontalPadding } = useResponsive();
  const router = useRouter();
  const { id: tripId, tab: paramTab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const useGlass = themeSpec.surface.useBlur;

  const [trip, setTrip] = useState<Trip | null>(null);
  const [allTrips, setAllTrips] = useState<Trip[]>([]);
  const [allScrapbook, setAllScrapbook] = useState<ScrapbookEntry[]>([]);
  const [snapsModalOpen, setSnapsModalOpen] = useState(false);
  const [membersModalOpen, setMembersModalOpen] = useState(false);
  const [recapModalOpen, setRecapModalOpen] = useState(false);
  const [detailTab, setDetailTab] = useState<'overview' | 'bills' | 'tools'>(
    paramTab === 'bills' || paramTab === 'tools' ? paramTab : 'overview'
  );

  useEffect(() => {
    if (paramTab === 'bills' || paramTab === 'tools' || paramTab === 'overview') {
      setDetailTab(paramTab);
    }
  }, [paramTab]);
  const [receiptPreview, setReceiptPreview] = useState<{ title: string; uri: string } | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [includePhotosInPdf, setIncludePhotosInPdf] = useState(true);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [members, setMembers] = useState<Person[]>([]);
  const [allPeople, setAllPeople] = useState<Person[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [channel, setChannel] = useState<'whatsapp' | 'email'>('whatsapp');
  const [settleTarget, setSettleTarget] = useState<SuggestedTransfer | null>(null);
  const [settleAmtStr, setSettleAmtStr] = useState('');
  const [settleError, setSettleError] = useState<string | null>(null);
  const [billSearch, setBillSearch] = useState('');
  const [billCategory, setBillCategory] = useState('All');
  const [billViewMode, setBillViewMode] = useState<'list' | 'day'>('list');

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
    setSettleTarget(t);
    setSettleAmtStr(String(fromMinorUnits(t.amountMinor, t.currencyCode)));
    setSettleError(null);
  };

  const handleConfirmPartialSettlement = async () => {
    if (!tripId || !settleTarget) return;
    let minor = 0;
    try {
      minor = toMinorUnits(settleAmtStr, settleTarget.currencyCode);
    } catch {
      setSettleError('Enter a valid amount.');
      return;
    }
    if (minor <= 0) {
      setSettleError('Amount must be greater than 0.');
      return;
    }
    if (minor > settleTarget.amountMinor) {
      setSettleError(
        `Cannot exceed owed amount (${formatMinorAmount(
          settleTarget.amountMinor,
          settleTarget.currencyCode
        )}).`
      );
      return;
    }
    await createSettlement({
      tripId,
      fromPersonId: settleTarget.fromPersonId,
      toPersonId: settleTarget.toPersonId,
      amountMinor: minor,
      currencyCode: settleTarget.currencyCode,
    });
    setSettleTarget(null);
    await loadData();
  };

  const handleUpiPay = async (t: SuggestedTransfer, upiUrl: string) => {
    try {
      await Linking.openURL(upiUrl);
    } catch {
      setConfirmDialog({
        title: 'Payment App Not Found',
        message: 'No UPI payment app is available on this device or browser.',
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

  const handleDeleteExpense = (exp: ExpenseRecord) => {
    setConfirmDialog({
      title: 'Delete Bill?',
      message: `Remove "${exp.title}" (${formatMinorAmount(exp.amountMinor, exp.currencyCode)})? Totals and settlements will recalculate automatically.`,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        await deleteExpense(exp.id);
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

  const handleExportCsv = async () => {
    if (!trip) return;
    try {
      const csv = buildTripBillsCsv({
        tripTitle: trip.title,
        expenses,
        settlements,
        peopleById,
      });
      const slug = trip.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'trip';
      const filename = `${slug}-bills.csv`;

      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }

      const file = new File(Paths.cache, filename);
      file.create({ intermediates: true, overwrite: true });
      await file.write(csv);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'text/csv',
          dialogTitle: `${trip.title} Bills CSV`,
        });
      }
    } catch (err) {
      setConfirmDialog({
        title: 'CSV Export Error',
        message: err instanceof Error ? err.message : 'Unable to export bills CSV.',
        hideCancel: true,
      });
    }
  };

  const handleExportPdf = async () => {
    if (!trip || pdfBusy) return;
    setPdfBusy(true);
    try {
      const linkedSnaps = allScrapbook
        .filter((s) => s.tripId === trip.id)
        .map((s) => ({
          title: s.title,
          locationLabel: s.locationLabel,
          caption: s.caption,
          imageUri: parseScrapbookMediaList(s)[0]?.uri || s.imageUri,
          createdAt: s.createdAt,
          isFavorite: s.isFavorite,
        }));

      let highlightSnaps: typeof linkedSnaps | undefined;
      if (includePhotosInPdf) {
        const picked = selectPdfHighlightSnaps(linkedSnaps, 3);
        if (Platform.OS === 'web') {
          highlightSnaps = picked;
        } else {
          const embedded: typeof linkedSnaps = [];
          for (const snap of picked) {
            embedded.push({
              ...snap,
              imageUri: snap.imageUri ? await toPortableImageUri(snap.imageUri) : '',
            });
          }
          highlightSnaps = embedded;
        }
      }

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
        highlightSnaps,
        includePhotos: includePhotosInPdf,
      });

      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const iframe = document.createElement('iframe');
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        iframe.srcdoc = html;
        iframe.onload = () => {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          setTimeout(() => iframe.remove(), 1500);
        };
        document.body.appendChild(iframe);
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

  const tripDateText =
    trip && (trip.startDate || trip.endDate)
      ? `${trip.startDate ?? ''} ${trip.endDate ? `– ${trip.endDate}` : ''}`.trim()
      : 'Ongoing trip';

  const boundStyle = {
    width: '100%' as const,
    maxWidth: formMaxWidth,
    alignSelf: 'center' as const,
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <LiquidBackdrop />
      <View style={[styles.topBar, boundStyle, { paddingHorizontal: horizontalPadding }]}>
        <BackButton fallbackHref="/(tabs)/trips" onPress={() => router.back()} />
        <View style={{ flex: 1, minWidth: 0 }} />
        <View style={styles.topRightActions}>
          <Pressable onPress={() => setRecapModalOpen(true)}>
            <GlassSurface borderRadius={999} style={styles.pillBtn}>
              <Text style={[styles.pillBtnText, { color: palette.ink }]}>✨ Recap</Text>
            </GlassSurface>
          </Pressable>
          <Pressable
            onPress={() =>
              router.push({ pathname: '/trip/create', params: { tripId } })
            }
          >
            <GlassSurface borderRadius={999} style={styles.pillBtn}>
              <Text style={[styles.pillBtnText, { color: palette.ink }]}>✏️</Text>
            </GlassSurface>
          </Pressable>
          <Pressable
            onPress={() =>
              router.push({ pathname: '/expense/add', params: { tripId } })
            }
          >
            <GlassSurface
              borderRadius={999}
              style={[styles.pillBtn, { backgroundColor: palette.accentSoft, borderColor: palette.accent }]}
            >
              <Text style={[styles.pillBtnText, { color: palette.accent }]}>+ Bill</Text>
            </GlassSurface>
          </Pressable>
        </View>
      </View>

      <KeyboardAwareContainer>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          boundStyle,
          { paddingHorizontal: horizontalPadding },
        ]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {/* Calm Unified Hero Card */}
        {trip ? (() => {
          const heroSpent =
            summaries.find((s) => s.currencyCode === trip.defaultCurrency)?.totalSpendMinor ??
            summaries[0]?.totalSpendMinor ??
            0;
          const heroCur =
            summaries.find((s) => s.currencyCode === trip.defaultCurrency)?.currencyCode ??
            trip.defaultCurrency;
          const b =
            trip.budgetCapMinor && trip.budgetCapMinor > 0
              ? computeBudgetStatus(trip.budgetCapMinor, heroSpent)
              : null;
          const barColor =
            b?.tone === 'over'
              ? palette.danger
              : b?.tone === 'warning'
                ? palette.warm
                : palette.accent;
          return (
            <GlassSurface variant="card" borderRadius={22} style={styles.heroCard}>
              <Text style={[styles.heroTitle, { color: palette.ink }]} numberOfLines={1}>
                {trip.emoji} {trip.title}
              </Text>
              <Text style={[styles.heroDate, { color: palette.sub }]}>{tripDateText}</Text>

              <View style={styles.heroSpendRow}>
                <Text style={[styles.heroAmount, { color: palette.ink }]}>
                  {formatMinorAmount(heroSpent, heroCur)}
                </Text>
                <Text style={[styles.heroSpentLbl, { color: palette.sub }]}>spent</Text>
              </View>

              {b ? (
                <View style={{ gap: 5 }}>
                  <View style={styles.heroBarTrack}>
                    <View
                      style={{
                        height: '100%',
                        borderRadius: 999,
                        backgroundColor: barColor,
                        width: `${Math.min(100, b.percentUsed)}%`,
                      }}
                    />
                  </View>
                  <Text style={[styles.heroBudgetMeta, { color: palette.sub }]}>
                    {b.tone === 'over'
                      ? `Over budget by ${formatMinorAmount(Math.abs(b.remainingMinor), heroCur)}`
                      : `${b.percentUsed}% of ${formatMinorAmount(b.capMinor, heroCur)}`}
                  </Text>
                </View>
              ) : null}

              <View style={styles.heroMembersRow}>
                <View style={styles.avatarStack}>
                  {members.slice(0, 5).map((m, idx) => (
                    <View
                      key={m.id}
                      style={[
                        styles.avatarRing,
                        {
                          marginLeft: idx === 0 ? 0 : -8,
                          borderColor: palette.mode === 'dark' ? '#0B1220' : '#FFFFFF',
                        },
                      ]}
                    >
                      <PersonAvatar name={m.name} color={m.avatarColor} size={28} />
                    </View>
                  ))}
                </View>
                <Pressable
                  onPress={() => setMembersModalOpen(true)}
                  style={[styles.heroAddBtn, { backgroundColor: palette.accentSoft, borderColor: palette.accent }]}
                >
                  <Text style={[styles.heroAddText, { color: palette.accent }]}>
                    + Add ({members.length})
                  </Text>
                </Pressable>
              </View>
            </GlassSurface>
          );
        })() : null}

        {/* Clean 3-Tab Segmented Switcher */}
        <View
          style={[
            styles.segBar,
            {
              backgroundColor:
                palette.mode === 'dark'
                  ? 'rgba(255,255,255,0.08)'
                  : 'rgba(15,23,42,0.06)',
              borderColor:
                palette.mode === 'dark'
                  ? 'rgba(255,255,255,0.14)'
                  : 'rgba(255,255,255,0.72)',
            },
          ]}
        >
          {(
            [
              { id: 'overview' as const, label: 'Overview' },
              { id: 'bills' as const, label: `Bills (${expenses.length})` },
              { id: 'tools' as const, label: 'Tools' },
            ]
          ).map((tab) => {
            const active = detailTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setDetailTab(tab.id)}
                style={[
                  styles.segBtn,
                  active && [
                    styles.segBtnActive,
                    {
                      backgroundColor:
                        palette.mode === 'dark'
                          ? 'rgba(255,255,255,0.18)'
                          : 'rgba(255,255,255,0.95)',
                    },
                  ],
                ]}
              >
                <Text
                  style={[
                    styles.segText,
                    {
                      color: active ? palette.ink : palette.sub,
                      fontWeight: active ? '800' : '600',
                    },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {detailTab === 'tools' && trip ? (
          <TripToolsHub
            trip={trip}
            expenses={expenses}
            linkedSnaps={allScrapbook.filter((sc) => sc.tripId === trip.id)}
            includePhotosInPdf={includePhotosInPdf}
            onToggleIncludePhotosInPdf={() => setIncludePhotosInPdf((v) => !v)}
            onExportPdf={handleExportPdf}
            onExportCsv={handleExportCsv}
            pdfBusy={pdfBusy}
            onError={(title, message) =>
              setConfirmDialog({ title, message, hideCancel: true })
            }
          />
        ) : null}
        {/* Per-currency Settlement Cards (Overview Tab) */}
        {detailTab === 'overview' ? (
        summaries.length === 0 ? (
          <GlassSurface variant="card" borderRadius={18} style={styles.card}>
            <Text style={[styles.emptyText, { color: palette.sub }]}>
              No expenses yet. Tap + Bill to add the first expense.
            </Text>
          </GlassSurface>
        ) : (
          summaries.map((summary) => (
            <GlassSurface key={summary.currencyCode} variant="card" borderRadius={18} style={styles.card}>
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
                      style={[
                        styles.transferRow,
                        { backgroundColor: useGlass ? palette.glassStrong : palette.tile },
                      ]}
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
            </GlassSurface>
          ))
        )
        ) : null}

        {/* Share Channels + Reminder (Tools Tab) */}
        {detailTab === 'tools' ? (
        <>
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
        >
          <GlassSurface variant="card" borderRadius={16} style={styles.reminderBtn}>
            <Text style={[styles.reminderText, { color: palette.ink }]}>
              {pdfBusy ? 'Generating PDF Summary...' : '📄 Export PDF Summary'}
            </Text>
          </GlassSurface>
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

        {/* Linked Memories Shortcut */}
        {(() => {
          const tripSnapsCount = allScrapbook.filter((sc) => sc.tripId === tripId).length;
          return (
            <GlassSurface variant="card" borderRadius={18} style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.sectionLabel, { color: palette.muted }]}>
                    TRIP MEMORIES ({tripSnapsCount})
                  </Text>
                  <Text style={[styles.historySub, { color: palette.sub }]}>
                    {tripSnapsCount === 0
                      ? 'No memories linked yet'
                      : `${tripSnapsCount} linked ${tripSnapsCount === 1 ? 'memory' : 'memories'}`}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                  {tripSnapsCount > 0 ? (
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/(tabs)',
                          params: { tripId, from: 'trip' },
                        })
                      }
                      style={[styles.paidBtn, { backgroundColor: palette.glassStrong }]}
                    >
                      <Text style={[styles.paidBtnText, { color: palette.ink }]}>
                        View ›
                      </Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => setSnapsModalOpen(true)}
                    style={[styles.paidBtn, { backgroundColor: palette.accentSoft }]}
                  >
                    <Text style={[styles.paidBtnText, { color: palette.accent }]}>
                      📷 Link
                    </Text>
                  </Pressable>
                </View>
              </View>
            </GlassSurface>
          );
        })()}

        {/* Share Slip Preview */}
        <GlassSurface variant="card" borderRadius={18} style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={[styles.cardTitle, { color: palette.ink }]}>
              {channel === 'whatsapp'
                ? 'WhatsApp Summary'
                : 'Email Summary'}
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
          <View style={[styles.slipBox, { backgroundColor: useGlass ? palette.glassStrong : palette.tile }]}>
            <Text style={[styles.slipText, { color: palette.sub }]}>
              {channel === 'whatsapp'
                ? whatsAppText
                : `Subject: ${emailSummary.subject}\n\n${emailSummary.body}`}
            </Text>
          </View>
        </GlassSurface>
        </>
        ) : null}

        {/* Recorded Settlements History (Bills Tab) */}
        {detailTab === 'bills' && settlements.length > 0 ? (
          <GlassSurface variant="card" borderRadius={18} style={styles.card}>
            <Text style={[styles.sectionLabel, { color: palette.muted }]}>
              RECORDED SETTLEMENTS ({settlements.length})
            </Text>
            {settlements.map((s) => (
              <View
                key={s.id}
                style={[
                  styles.historyRow,
                  { backgroundColor: useGlass ? palette.glassStrong : palette.tile },
                ]}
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
          </GlassSurface>
        ) : null}

        {/* Design B: Clean Balances Card with Status Badges & Color-Coded Bars */}
        {detailTab === 'overview' ? summaries.map((summary) => {
          const rows = getMemberBreakdown(
            summary,
            members.map((m) => m.id)
          );
          if (rows.length === 0) return null;
          const maxAbsNet = Math.max(1, ...rows.map((r) => Math.abs(r.netMinor)));
          const pendingCount = summary.transfers.length;
          return (
            <GlassSurface key={`bd_${summary.currencyCode}`} variant="card" borderRadius={18} style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={[styles.sectionLabel, { color: palette.ink, fontSize: 13, letterSpacing: 0 }]}>
                  Balances ({summary.currencyCode})
                </Text>
                <View
                  style={{
                    backgroundColor: pendingCount === 0 ? palette.accentSoft : palette.dangerSoft,
                    paddingHorizontal: 9,
                    paddingVertical: 3,
                    borderRadius: 999,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '800',
                      color: pendingCount === 0 ? palette.accent : palette.danger,
                    }}
                  >
                    {pendingCount === 0 ? 'All settled ✓' : `${pendingCount} pending`}
                  </Text>
                </View>
              </View>
              {rows.map((r) => {
                const person = peopleById[r.personId];
                const name = person?.name ?? r.personId;
                const paid = formatMinorAmount(r.paidMinor, summary.currencyCode);
                const share = formatMinorAmount(r.shareMinor, summary.currencyCode);
                const absAmt = formatMinorAmount(Math.abs(r.netMinor), summary.currencyCode);
                const isCreditor = r.netMinor > 0;
                const isDebtor = r.netMinor < 0;
                const barPct = Math.round((Math.abs(r.netMinor) / maxAbsNet) * 100);
                const outgoing = summary.transfers.find((t) => t.fromPersonId === r.personId);
                const outgoingToName = outgoing
                  ? peopleById[outgoing.toPersonId]?.name ?? outgoing.toPersonId
                  : null;
                const payHint = outgoing
                  ? `Pay ${outgoingToName} ${formatMinorAmount(outgoing.amountMinor, summary.currencyCode)} • `
                  : '';

                const statusLabel = isCreditor
                  ? `Gets back ${absAmt}`
                  : isDebtor
                  ? `Owes ${absAmt}`
                  : 'Settled ✓';
                const statusColor = isCreditor
                  ? palette.accent
                  : isDebtor
                  ? palette.danger
                  : palette.muted;
                const statusBg = isCreditor
                  ? palette.accentSoft
                  : isDebtor
                  ? palette.dangerSoft
                  : palette.tile;

                return (
                  <View
                    key={r.personId}
                    style={[
                      styles.historyRow,
                      {
                        flexDirection: 'column',
                        alignItems: 'stretch',
                        gap: 8,
                        backgroundColor: useGlass ? palette.glassStrong : palette.tile,
                      },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <PersonAvatar
                        name={name}
                        color={person?.avatarColor ?? palette.accent}
                        size={36}
                      />
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                          <Text style={[styles.historyTitle, { color: palette.ink }]}>
                            {name}
                          </Text>
                          <View
                            style={{
                              backgroundColor: statusBg,
                              paddingHorizontal: 8,
                              paddingVertical: 2,
                              borderRadius: 999,
                            }}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '800', color: statusColor }}>
                              {statusLabel}
                            </Text>
                          </View>
                        </View>
                        <Text style={[styles.historySub, { color: palette.sub }]} numberOfLines={1}>
                          {payHint}Paid {paid} • Share {share}
                        </Text>
                      </View>
                      {outgoing ? (
                        <Pressable
                          onPress={() => handleMarkPaid(outgoing)}
                          style={[styles.paidBtn, { backgroundColor: palette.accent }]}
                        >
                          <Text style={[styles.paidBtnText, { color: palette.accentInk }]}>
                            Settle
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                    <View
                      style={{
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: palette.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
                        overflow: 'hidden',
                      }}
                    >
                      <View
                        style={{
                          height: 6,
                          borderRadius: 3,
                          width: `${r.netMinor === 0 ? 100 : Math.max(10, barPct)}%`,
                          backgroundColor: isCreditor
                            ? palette.accent
                            : isDebtor
                            ? palette.danger
                            : palette.border,
                        }}
                      />
                    </View>
                  </View>
                );
              })}
            </GlassSurface>
          );
        }) : null}

        {/* Expense Log (Bills Tab) */}
        {detailTab === 'bills' ? (
          expenses.length === 0 ? (
            <GlassSurface variant="card" borderRadius={18} style={styles.card}>
              <Text style={[styles.emptyText, { color: palette.sub }]}>
                No bills yet for this trip.
              </Text>
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: '/expense/add',
                    params: { tripId },
                  })
                }
                style={[
                  styles.paidBtn,
                  { backgroundColor: palette.accent, alignSelf: 'center', marginTop: 12 },
                ]}
              >
                <Text style={[styles.paidBtnText, { color: palette.accentInk }]}>
                  + Add First Bill
                </Text>
              </Pressable>
            </GlassSurface>
          ) : (() => {
            const BILL_CATS = ['All', 'Food', 'Ride', 'Stay', 'Activity', 'Shop'];
            const filtered = filterExpenses(expenses, {
              query: billSearch,
              category: billCategory,
            });
            const dayGroups = billViewMode === 'day' ? groupExpensesByDay(filtered) : [];
            const totalsByCur: Record<string, number> = {};
            for (const e of filtered) {
              totalsByCur[e.currencyCode] = (totalsByCur[e.currencyCode] ?? 0) + e.amountMinor;
            }
            const totalLabel = Object.entries(totalsByCur)
              .map(([cur, minor]) => formatMinorAmount(minor, cur))
              .join(' + ');

            const renderBillRow = (exp: ExpenseRecord) => (
              <Pressable
                key={exp.id}
                onPress={() =>
                  router.push({
                    pathname: '/expense/add',
                    params: { tripId, expenseId: exp.id },
                  })
                }
                style={[
                  styles.historyRow,
                  { backgroundColor: useGlass ? palette.glassStrong : palette.tile },
                ]}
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
                {exp.scrapbookEntryId ? (
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      router.push({
                        pathname: '/scrapbook/view/[id]',
                        params: { id: exp.scrapbookEntryId! },
                      });
                    }}
                    hitSlop={6}
                    style={[styles.receiptChip, { backgroundColor: palette.warmSoft }]}
                  >
                    <Text style={[styles.receiptChipText, { color: palette.warm }]}>📸</Text>
                  </Pressable>
                ) : null}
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
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    router.push({
                      pathname: '/expense/add',
                      params: { tripId, cloneFromExpenseId: exp.id },
                    });
                  }}
                  hitSlop={6}
                  style={[styles.receiptChip, { backgroundColor: palette.accentSoft }]}
                >
                  <Text style={[styles.receiptChipText, { color: palette.accent }]}>⧉</Text>
                </Pressable>
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    handleDeleteExpense(exp);
                  }}
                  hitSlop={6}
                  style={[styles.receiptChip, { backgroundColor: palette.dangerSoft }]}
                >
                  <Text style={[styles.receiptChipText, { color: palette.danger }]}>🗑️</Text>
                </Pressable>
                <Text style={[styles.editLink, { color: palette.accent }]}>Edit ▸</Text>
              </Pressable>
            );

            return (
              <GlassSurface variant="card" borderRadius={18} style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={{ flexDirection: 'row', gap: 4 }}>
                    {(['list', 'day'] as const).map((mode) => {
                      const active = billViewMode === mode;
                      return (
                        <Pressable
                          key={mode}
                          onPress={() => setBillViewMode(mode)}
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 999,
                            backgroundColor: active ? palette.accent : palette.tile,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 11,
                              fontWeight: '800',
                              color: active ? palette.accentInk : palette.sub,
                            }}
                          >
                            {mode === 'list' ? 'List' : 'By Day'}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: '/expense/add',
                        params: { tripId },
                      })
                    }
                    style={[styles.paidBtn, { backgroundColor: palette.accentSoft }]}
                  >
                    <Text style={[styles.paidBtnText, { color: palette.accent }]}>
                      + Add Bill
                    </Text>
                  </Pressable>
                </View>

                <TextInput
                  value={billSearch}
                  onChangeText={setBillSearch}
                  placeholder="🔍 Search bills..."
                  placeholderTextColor={palette.muted}
                  style={{
                    backgroundColor: palette.tile,
                    color: palette.ink,
                    borderRadius: 12,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    fontSize: 13,
                    borderWidth: 1,
                    borderColor: palette.border,
                  }}
                />

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ flexGrow: 0, flexShrink: 0 }}
                  contentContainerStyle={{ gap: 6, alignItems: 'center' }}
                >
                  {BILL_CATS.map((cat) => {
                    const active = billCategory === cat;
                    return (
                      <Pressable
                        key={cat}
                        onPress={() => setBillCategory(cat)}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 999,
                          backgroundColor: active ? palette.accentSoft : palette.tile,
                          borderWidth: 1,
                          borderColor: active ? palette.accent : palette.border,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 11.5,
                            fontWeight: '700',
                            color: active ? palette.accent : palette.sub,
                          }}
                        >
                          {cat}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                <Text style={[styles.sectionLabel, { color: palette.muted }]}>
                  Showing {filtered.length} {filtered.length === 1 ? 'bill' : 'bills'}
                  {totalLabel ? ` • ${totalLabel}` : ''}
                </Text>

                {filtered.length === 0 ? (
                  <Text style={[styles.emptyText, { color: palette.sub }]}>
                    No bills match your filter.
                  </Text>
                ) : billViewMode === 'day' ? (
                  dayGroups.map((dg) => {
                    const dayTotal = Object.entries(dg.totalByCurrency)
                      .map(([cur, minor]) => formatMinorAmount(minor, cur))
                      .join(' + ');
                    return (
                      <View key={dg.dateKey} style={{ gap: 6 }}>
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            paddingHorizontal: 4,
                            paddingTop: 4,
                          }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '800', color: palette.accent }}>
                            {dg.label}
                          </Text>
                          <Text style={{ fontSize: 11, fontWeight: '800', color: palette.ink }}>
                            {dayTotal}
                          </Text>
                        </View>
                        {dg.expenses.map(renderBillRow)}
                      </View>
                    );
                  })
                ) : (
                  filtered.map(renderBillRow)
                )}
              </GlassSurface>
            );
          })()
        ) : null}
      </ScrollView>
      </KeyboardAwareContainer>

      {trip ? (
        <TripRecapModal
          visible={recapModalOpen}
          trip={trip}
          entries={allScrapbook.filter((s) => s.tripId === tripId)}
          onClose={() => setRecapModalOpen(false)}
        />
      ) : null}
      <TripSnapsModal
        visible={snapsModalOpen}
        trip={trip}
        allTrips={allTrips}
        entries={allScrapbook}
        onUpdated={loadData}
        onClose={() => setSnapsModalOpen(false)}
      />

      <TripMembersModal
        visible={membersModalOpen}
        trip={trip}
        onUpdated={loadData}
        onClose={() => setMembersModalOpen(false)}
      />

      {/* Partial / Full Settlement Modal */}
      <Modal
        visible={Boolean(settleTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setSettleTarget(null)}
      >
        <KeyboardAwareContainer>
          <Pressable
            style={[
              styles.modalBackdrop,
              { backgroundColor: palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)' },
            ]}
            onPress={() => setSettleTarget(null)}
          >
            <Pressable
              onPress={(e) => e.stopPropagation()}
              style={{ width: '100%', maxWidth: 420, alignSelf: 'center' }}
            >
              <GlassSurface variant="modal" borderRadius={22} style={styles.receiptModalCard}>
                {settleTarget ? (() => {
                  const fromName =
                    peopleById[settleTarget.fromPersonId]?.name ?? settleTarget.fromPersonId;
                  const toName =
                    peopleById[settleTarget.toPersonId]?.name ?? settleTarget.toPersonId;
                  const owedStr = formatMinorAmount(
                    settleTarget.amountMinor,
                    settleTarget.currencyCode
                  );
                  const sym = getCurrencyInfo(settleTarget.currencyCode).symbol;
                  return (
                    <>
                      <Text style={[styles.cardTitle, { color: palette.ink, fontSize: 16 }]}>
                        Record Payment
                      </Text>
                      <Text style={[styles.historySub, { color: palette.sub, fontSize: 12.5 }]}>
                        {fromName} → {toName} • Owed: {owedStr}
                      </Text>
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 8,
                          backgroundColor: useGlass ? palette.glassStrong : palette.tile,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: palette.border,
                          paddingHorizontal: 12,
                          paddingVertical: 8,
                        }}
                      >
                        <Text style={{ fontSize: 16, fontWeight: '800', color: palette.accent }}>
                          {sym}
                        </Text>
                        <TextInput
                          value={settleAmtStr}
                          onChangeText={(txt) => {
                            setSettleAmtStr(txt);
                            setSettleError(null);
                          }}
                          keyboardType="decimal-pad"
                          style={{
                            flex: 1,
                            fontSize: 17,
                            fontWeight: '800',
                            color: palette.ink,
                            padding: 0,
                          }}
                        />
                        <Pressable
                          onPress={() => {
                            setSettleAmtStr(
                              String(fromMinorUnits(settleTarget.amountMinor, settleTarget.currencyCode))
                            );
                            setSettleError(null);
                          }}
                          style={[styles.pillBtn, { backgroundColor: palette.accentSoft }]}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '800', color: palette.accent }}>
                            Full
                          </Text>
                        </Pressable>
                      </View>
                      {settleError ? (
                        <Text style={{ color: palette.danger, fontSize: 11.5, fontWeight: '700' }}>
                          {settleError}
                        </Text>
                      ) : null}
                      <View style={{ flexDirection: 'row', gap: 10 }}>
                        <Pressable
                          onPress={() => setSettleTarget(null)}
                          style={[styles.shareBtn, { backgroundColor: palette.tile }]}
                        >
                          <Text style={[styles.shareBtnText, { color: palette.ink }]}>Cancel</Text>
                        </Pressable>
                        <Pressable
                          onPress={handleConfirmPartialSettlement}
                          style={[styles.shareBtn, { backgroundColor: palette.accent }]}
                        >
                          <Text style={[styles.shareBtnText, { color: palette.accentInk }]}>
                            Mark Paid
                          </Text>
                        </Pressable>
                      </View>
                    </>
                  );
                })() : null}
              </GlassSurface>
            </Pressable>
          </Pressable>
        </KeyboardAwareContainer>
      </Modal>

      {/* Fullscreen Receipt Viewer Modal */}
      <Modal
        visible={Boolean(receiptPreview)}
        transparent
        animationType="fade"
        onRequestClose={() => setReceiptPreview(null)}
      >
        <Pressable
          style={[
            styles.modalBackdrop,
            { backgroundColor: palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)' },
          ]}
          onPress={() => setReceiptPreview(null)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 480, alignSelf: 'center' }}
          >
            <GlassSurface variant="modal" borderRadius={22} style={styles.receiptModalCard}>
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
              <>
                <Image
                  source={{ uri: receiptPreview.uri }}
                  style={styles.receiptFullImage}
                  resizeMode="contain"
                />
                <View style={styles.shareGrid}>
                  <Pressable
                    onPress={async () => {
                      try {
                        await saveImageToGallery(receiptPreview.uri);
                        setConfirmDialog({
                          title: 'Saved to Gallery',
                          message: 'Receipt saved to Pictures/Travelmate.',
                          hideCancel: true,
                        });
                      } catch (err) {
                        setConfirmDialog({
                          title: 'Save Failed',
                          message: err instanceof Error ? err.message : 'Unable to save receipt.',
                          hideCancel: true,
                        });
                      }
                    }}
                    style={[styles.shareBtn, { backgroundColor: palette.accent }]}
                  >
                    <Text style={[styles.shareBtnTextWhite, { color: palette.accentInk }]}>
                      🖼️ Save to Gallery
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={async () => {
                      try {
                        const ok = await saveFileToUserFolder(
                          receiptPreview.uri,
                          `${receiptPreview.title.slice(0, 20)}_${Date.now()}.jpg`,
                          'image/jpeg'
                        );
                        if (ok) {
                          setConfirmDialog({
                            title: 'Saved to Folder',
                            message: 'Receipt saved to selected folder.',
                            hideCancel: true,
                          });
                        }
                      } catch (err) {
                        setConfirmDialog({
                          title: 'Save Failed',
                          message: err instanceof Error ? err.message : 'Unable to save file.',
                          hideCancel: true,
                        });
                      }
                    }}
                    style={[styles.shareBtn, { backgroundColor: palette.tile }]}
                  >
                    <Text style={[styles.shareBtnText, { color: palette.ink }]}>
                      📂 Save to Folder
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : null}
            </GlassSurface>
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
  pillBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  pillBtnText: { fontSize: 12, fontWeight: '700' },
  topRightActions: { flexDirection: 'row', gap: 6 },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 15, fontWeight: '800' },
  scroll: { padding: 16, gap: 12 },
  card: { borderRadius: 18, borderWidth: 1, padding: 14, gap: 10 },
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
  heroCard: {
    padding: 16,
    gap: 10,
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  heroDate: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: -6,
  },
  heroSpendRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginTop: 2,
  },
  heroAmount: {
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  heroSpentLbl: {
    fontSize: 13,
    fontWeight: '600',
  },
  heroBarTrack: {
    height: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(148,163,184,0.22)',
    overflow: 'hidden',
  },
  heroBudgetMeta: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  heroMembersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  avatarStack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarRing: {
    borderRadius: 999,
    borderWidth: 2,
  },
  heroAddBtn: {
    borderRadius: RADII.pill,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  heroAddText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  segBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    padding: 3,
    gap: 2,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBtnActive: {
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  segText: {
    fontSize: 12.5,
  },
});
