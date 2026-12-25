import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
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
import {
  createExpense,
  createScrapbookEntry,
  deleteExpense,
  getExpenseById,
  getTripById,
  getTripMembers,
  listScrapbookEntries,
  listTrips,
  updateExpense,
  type Person,
  type ScrapbookEntry,
  type Trip,
} from '@/db/repository';
import { pickReceiptFromCamera, pickReceiptFromGallery } from '@/services/media';
import {
  CURRENCIES,
  formatMinorAmount,
  fromMinorUnits,
  getCurrencyInfo,
  toMinorUnits,
} from '@/domain/currency';
import {
  computeEqualSplit,
  computePercentSplit,
  validateExactSplit,
  type SplitMode,
} from '@/domain/splits';
import { parseSpokenExpense } from '@/domain/scrapbookMedia';
import { startVoiceDictation } from '@/services/voice';
import { useAppTheme } from '@/theme/ThemeProvider';
import { useResponsive } from '@/theme/responsive';
import { RADII } from '@/theme/tokens';

const CATEGORIES = [
  { id: 'Food', icon: '🍽️' },
  { id: 'Ride', icon: '🛵' },
  { id: 'Stay', icon: '🏨' },
  { id: 'Activity', icon: '🎟️' },
  { id: 'Shop', icon: '🛍️' },
];

const NUMPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', '⌫'],
];

export default function AddExpenseScreen() {
  const { palette, defaultCurrency } = useAppTheme();
  const { horizontalPadding, isShortScreen } = useResponsive();
  const router = useRouter();
  const {
    tripId: paramTripId,
    expenseId,
    cloneFromExpenseId,
    scrapbookEntryId: paramScrapbookId,
    prefillTitle,
    prefillReceiptUri,
  } = useLocalSearchParams<{
    tripId?: string;
    expenseId?: string;
    cloneFromExpenseId?: string;
    scrapbookEntryId?: string;
    prefillTitle?: string;
    prefillReceiptUri?: string;
  }>();
  const isEditing = Boolean(expenseId);

  const [activeTripId, setActiveTripId] = useState(paramTripId ?? '');
  const [allTrips, setAllTrips] = useState<Trip[]>([]);
  const [tripPickerOpen, setTripPickerOpen] = useState(false);

  const [trip, setTrip] = useState<Trip | null>(null);
  const [members, setMembers] = useState<Person[]>([]);
  const [currencyCode, setCurrencyCode] = useState(defaultCurrency);
  const [amountStr, setAmountStr] = useState('0');
  const [category, setCategory] = useState('Food');
  const [customTitle, setCustomTitle] = useState(!expenseId && prefillTitle ? prefillTitle : '');
  const [titleModalOpen, setTitleModalOpen] = useState(false);

  const [paidById, setPaidById] = useState('self');
  const [splitIds, setSplitIds] = useState<Set<string>>(new Set());
  const [splitMode, setSplitMode] = useState<SplitMode>('equal');
  const [splitDrawerOpen, setSplitDrawerOpen] = useState(false);

  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  const [percentInputs, setPercentInputs] = useState<Record<string, string>>({});
  const [receiptUri, setReceiptUri] = useState<string | null>(
    !expenseId && prefillReceiptUri ? prefillReceiptUri : null
  );
  const [linkedScrapbookId, setLinkedScrapbookId] = useState<string | null>(
    !expenseId && paramScrapbookId ? paramScrapbookId : null
  );
  const [saveToMemories, setSaveToMemories] = useState(false);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [scrapbookPickOpen, setScrapbookPickOpen] = useState(false);
  const [scrapbookSnaps, setScrapbookSnaps] = useState<ScrapbookEntry[]>([]);
  const [listeningBill, setListeningBill] = useState(false);
  const [membersModalOpen, setMembersModalOpen] = useState(false);
  const [payerModalOpen, setPayerModalOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  useEffect(() => {
    listTrips().then((rows) => {
      setAllTrips(rows);
      if (!activeTripId && rows.length > 0) {
        setActiveTripId(rows[0].id);
      }
    });
  }, [activeTripId]);

  useEffect(() => {
    if (!activeTripId) return;
    let cancelled = false;

    Promise.all([
      getTripById(activeTripId),
      getTripMembers(activeTripId),
      expenseId
        ? getExpenseById(expenseId)
        : cloneFromExpenseId
        ? getExpenseById(cloneFromExpenseId)
        : Promise.resolve(null),
    ]).then(([t, m, existing]) => {
      if (cancelled) return;
      if (t) {
        setTrip(t);
        if (!existing) setCurrencyCode(t.defaultCurrency);
      }
      setMembers(m);

      if (existing) {
        const cur = getCurrencyInfo(existing.currencyCode);
        const amt = fromMinorUnits(existing.amountMinor, existing.currencyCode);
        setCurrencyCode(existing.currencyCode);
        setAmountStr(
          cur.decimals === 0 ? String(Math.round(amt)) : String(Number(amt.toFixed(cur.decimals)))
        );
        setCategory(existing.category);
        setCustomTitle(existing.title === existing.category ? '' : existing.title);
        setPaidById(existing.paidByPersonId);
        setSplitMode(existing.splitMode);
        setReceiptUri(existing.receiptUri ?? null);
        setLinkedScrapbookId(existing.scrapbookEntryId ?? null);
        setSplitIds(new Set(existing.splits.map((s) => s.personId)));

        const nextExact: Record<string, string> = {};
        const nextPct: Record<string, string> = {};
        for (const s of existing.splits) {
          const shareVal = fromMinorUnits(s.shareMinor, existing.currencyCode);
          nextExact[s.personId] = String(shareVal);
          if (s.percentageBp != null) {
            nextPct[s.personId] = String(s.percentageBp / 100);
          }
        }
        setExactInputs(nextExact);
        setPercentInputs(nextPct);
      } else {
        setSplitIds(new Set(m.map((p) => p.id)));
        if (m.length > 0) {
          setPaidById(m.find((p) => p.isSelf)?.id ?? m[0].id);
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [activeTripId, expenseId, cloneFromExpenseId]);

  const currencyInfo = getCurrencyInfo(currencyCode);

  const amountMinor = useMemo(() => {
    try {
      return toMinorUnits(amountStr, currencyCode);
    } catch {
      return 0;
    }
  }, [amountStr, currencyCode]);

  const selectedMembers = useMemo(
    () => members.filter((m) => splitIds.has(m.id)),
    [members, splitIds]
  );

  const liveShares = useMemo(() => {
    if (selectedMembers.length === 0 || amountMinor <= 0) {
      return {} as Record<string, number>;
    }
    if (splitMode === 'equal') {
      return computeEqualSplit(
        amountMinor,
        selectedMembers.map((m) => m.id)
      );
    }
    if (splitMode === 'exact') {
      const res: Record<string, number> = {};
      for (const m of selectedMembers) {
        try {
          res[m.id] = toMinorUnits(exactInputs[m.id] || '0', currencyCode);
        } catch {
          res[m.id] = 0;
        }
      }
      return res;
    }
    const bps: Record<string, number> = {};
    for (const m of selectedMembers) {
      const pct = Number.parseFloat(percentInputs[m.id] || '0');
      bps[m.id] = Number.isFinite(pct) ? Math.round(pct * 100) : 0;
    }
    try {
      return computePercentSplit(
        amountMinor,
        bps,
        selectedMembers.map((m) => m.id)
      );
    } catch {
      return {};
    }
  }, [selectedMembers, amountMinor, splitMode, exactInputs, percentInputs, currencyCode]);

  const tapKey = (k: string) => {
    if (k === '⌫') {
      setAmountStr((prev) => (prev.length > 1 ? prev.slice(0, -1) : '0'));
      return;
    }
    if (k === '.') {
      if (currencyInfo.decimals === 0) return;
      setAmountStr((prev) => (prev.includes('.') ? prev : `${prev}.`));
      return;
    }
    setAmountStr((prev) => {
      if (prev === '0') return k;
      if (prev.length >= 9) return prev;
      const dotIdx = prev.indexOf('.');
      if (dotIdx !== -1 && prev.length - dotIdx > currencyInfo.decimals) return prev;
      return `${prev}${k}`;
    });
  };

  const cycleCurrency = () => {
    const idx = CURRENCIES.findIndex((c) => c.code === currencyCode);
    const next = CURRENCIES[(idx + 1) % CURRENCIES.length];
    setCurrencyCode(next.code);
  };

  const toggleSplitMember = (personId: string) => {
    setSplitIds((prev) => {
      const next = new Set(prev);
      if (next.has(personId)) {
        if (next.size > 1) next.delete(personId);
      } else {
        next.add(personId);
      }
      return next;
    });
  };

  const openModeDrawer = (mode: SplitMode, forceReset = false) => {
    setSplitMode(mode);
    if (mode === 'exact') {
      const hasSaved =
        !forceReset &&
        selectedMembers.some((m) => (exactInputs[m.id] ?? '').trim().length > 0);
      if (!hasSaved) {
        const equal =
          amountMinor > 0 && selectedMembers.length > 0
            ? computeEqualSplit(amountMinor, selectedMembers.map((m) => m.id))
            : {};
        const next: Record<string, string> = {};
        for (const m of selectedMembers) {
          const val = (equal[m.id] ?? 0) / 10 ** currencyInfo.decimals;
          next[m.id] = val ? String(val) : '';
        }
        setExactInputs(next);
      }
      setSplitDrawerOpen(true);
    } else if (mode === 'percent') {
      const hasSaved =
        !forceReset &&
        selectedMembers.some((m) => (percentInputs[m.id] ?? '').trim().length > 0);
      if (!hasSaved) {
        const count = Math.max(1, selectedMembers.length);
        const base = Math.floor(100 / count);
        const next: Record<string, string> = {};
        selectedMembers.forEach((m, i) => {
          const val = i === 0 ? 100 - base * (count - 1) : base;
          next[m.id] = String(val);
        });
        setPercentInputs(next);
      }
      setSplitDrawerOpen(true);
    }
  };

  const handleSave = async (addAnother: boolean) => {
    if (!activeTripId) return;
    if (amountMinor <= 0) {
      setConfirmDialog({
        title: 'Enter amount',
        message: 'Tap the numpad to enter an expense amount.',
        hideCancel: true,
      });
      return;
    }
    if (selectedMembers.length === 0) {
      setConfirmDialog({
        title: 'Select members',
        message: 'At least one trip member must be included.',
        hideCancel: true,
      });
      return;
    }

    try {
      let finalShares: Record<string, number>;
      const bpsByMember: Record<string, number | null> = {};

      if (splitMode === 'equal') {
        finalShares = computeEqualSplit(
          amountMinor,
          selectedMembers.map((m) => m.id)
        );
      } else if (splitMode === 'exact') {
        const parsed: Record<string, number> = {};
        for (const m of selectedMembers) {
          parsed[m.id] = toMinorUnits(exactInputs[m.id] || '0', currencyCode);
        }
        finalShares = validateExactSplit(amountMinor, parsed);
      } else {
        const bps: Record<string, number> = {};
        for (const m of selectedMembers) {
          const pct = Number.parseFloat(percentInputs[m.id] || '0');
          if (!Number.isFinite(pct) || pct < 0) {
            throw new Error(`Invalid percentage for ${m.name}`);
          }
          bps[m.id] = Math.round(pct * 100);
          bpsByMember[m.id] = bps[m.id];
        }
        finalShares = computePercentSplit(
          amountMinor,
          bps,
          selectedMembers.map((m) => m.id)
        );
      }

      let finalScrapbookId = linkedScrapbookId;
      if (receiptUri && saveToMemories && !finalScrapbookId) {
        const createdSnap = await createScrapbookEntry({
          tripId: activeTripId,
          imageUri: receiptUri,
          title: customTitle.trim() || category,
        });
        finalScrapbookId = createdSnap.id;
        setLinkedScrapbookId(createdSnap.id);
      }

      const payload = {
        tripId: activeTripId,
        title: customTitle.trim() || category,
        category,
        amountMinor,
        currencyCode,
        paidByPersonId: paidById,
        splitMode,
        receiptUri,
        scrapbookEntryId: finalScrapbookId ?? null,
        splits: selectedMembers.map((m) => ({
          personId: m.id,
          shareMinor: finalShares[m.id],
          percentageBp: bpsByMember[m.id] ?? null,
        })),
      };

      if (expenseId) {
        await updateExpense(expenseId, payload);
        router.back();
        return;
      }

      await createExpense(payload);

      if (addAnother) {
        setAmountStr('0');
        setCustomTitle('');
        setReceiptUri(null);
        setLinkedScrapbookId(null);
        setSaveToMemories(false);
        setSplitMode('equal');
        setExactInputs({});
        setPercentInputs({});
        setSplitIds(new Set(members.map((m) => m.id)));
      } else {
        router.replace({
          pathname: '/trip/[id]/settle',
          params: { id: activeTripId, tab: 'bills' },
        });
      }
    } catch (err) {
      setConfirmDialog({
        title: 'Split Error',
        message: err instanceof Error ? err.message : 'Unable to save expense',
        hideCancel: true,
      });
    }
  };

  const handleDeleteExpense = () => {
    if (!expenseId) return;
    setConfirmDialog({
      title: 'Delete Expense?',
      message: customTitle.trim() || category,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        await deleteExpense(expenseId);
        router.back();
      },
    });
  };

  const payer = members.find((m) => m.id === paidById);
  const boundStyle = {
    width: '100%' as const,
    maxWidth: 540,
    alignSelf: 'center' as const,
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <LiquidBackdrop />
      {/* Top Bar */}
      <View style={[styles.topBar, boundStyle, { paddingHorizontal: horizontalPadding }]}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else if (activeTripId) {
              router.replace({
                pathname: '/trip/[id]/settle',
                params: { id: activeTripId, tab: 'bills' },
              });
            } else {
              router.replace('/(tabs)/trips');
            }
          }}
        >
          <GlassSurface borderRadius={999} style={styles.closeBtn}>
            <Text style={[styles.closeText, { color: palette.ink }]}>✕</Text>
          </GlassSurface>
        </Pressable>
        <Pressable
          disabled={isEditing || allTrips.length <= 1}
          onPress={() => setTripPickerOpen(true)}
          style={[
            styles.tripPill,
            {
              backgroundColor: palette.card,
              borderColor: !isEditing && allTrips.length > 1 ? palette.accent : palette.border,
            },
          ]}
        >
          <Text style={[styles.tripPillText, { color: palette.ink }]} numberOfLines={1}>
            {trip ? `${trip.emoji} ${trip.title}` : 'Trip'}
            {!isEditing && allTrips.length > 1 ? ' ▾' : ''}
          </Text>
        </Pressable>
        <Pressable
          onPress={cycleCurrency}
          style={[styles.currencyPill, { backgroundColor: palette.accentSoft }]}
        >
          <Text style={[styles.currencyPillText, { color: palette.accent }]}>
            {currencyCode} {currencyInfo.symbol} ↻
          </Text>
        </Pressable>
        <Pressable
          onPress={() => {
            setListeningBill(true);
            startVoiceDictation({
              onTranscript: (text, isFinal) => {
                if (!isFinal) return;
                const parsed = parseSpokenExpense(text);
                if (parsed.amountStr) setAmountStr(parsed.amountStr);
                if (parsed.category) setCategory(parsed.category);
                if (parsed.note) setCustomTitle(parsed.note);
              },
              onError: (msg) => {
                setListeningBill(false);
                setConfirmDialog({
                  title: 'Voice Bill Input',
                  message: msg,
                  hideCancel: true,
                });
              },
              onEnd: () => setListeningBill(false),
            });
          }}
          style={[
            styles.currencyPill,
            { backgroundColor: listeningBill ? palette.dangerSoft : palette.warmSoft },
          ]}
        >
          <Text
            style={[
              styles.currencyPillText,
              { color: listeningBill ? palette.danger : palette.warm },
            ]}
          >
            {listeningBill ? '🎙️ Listening...' : '🎙️ Voice'}
          </Text>
        </Pressable>
      </View>

      {/* Zero-Scroll on normal screens, graceful scroll on short phones */}
      <KeyboardAwareContainer>
      <ScrollView
        contentContainerStyle={[
          styles.body,
          boundStyle,
          { paddingHorizontal: horizontalPadding },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {/* Hero Amount + Category + Optional Note */}
        <GlassSurface
          variant="card"
          borderRadius={18}
          style={[styles.card, isShortScreen && { padding: 9, gap: 7 }]}
        >
          <View style={styles.amountRow}>
            <Text style={[styles.amountSymbol, isShortScreen && { fontSize: 18 }, { color: palette.accent }]}>
              {currencyInfo.symbol}
            </Text>
            <Text style={[styles.amountDigits, isShortScreen && { fontSize: 28 }, { color: palette.ink }]}>{amountStr}</Text>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.catRow}
          >
            {CATEGORIES.map((c) => {
              const active = c.id === category;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => setCategory(c.id)}
                  style={[
                    styles.catChip,
                    { backgroundColor: active ? palette.ink : palette.tile },
                  ]}
                >
                  <Text
                    style={[
                      styles.catText,
                      { color: active ? palette.bg : palette.sub },
                    ]}
                  >
                    {c.icon} {c.id}
                  </Text>
                </Pressable>
              );
            })}
            <Pressable
              onPress={() => setTitleModalOpen(true)}
              style={[styles.catChip, { backgroundColor: palette.warmSoft }]}
            >
              <Text style={[styles.catText, { color: palette.warm }]}>
                ✏️ {customTitle ? customTitle : 'Note'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setReceiptModalOpen(true)}
              style={[
                styles.catChip,
                { backgroundColor: receiptUri ? palette.accentSoft : palette.tile },
              ]}
            >
              <Text style={[styles.catText, { color: receiptUri ? palette.accent : palette.sub }]}>
                🧾 {receiptUri ? 'Receipt ✓' : 'Receipt'}
              </Text>
            </Pressable>
          </ScrollView>

          {receiptUri ? (
            <Pressable
              onPress={() => setReceiptModalOpen(true)}
              style={[styles.receiptBar, { backgroundColor: palette.tile }]}
            >
              <Image source={{ uri: receiptUri }} style={styles.receiptThumb} resizeMode="cover" />
              <Text style={[styles.receiptLabel, { color: palette.ink }]} numberOfLines={1}>
                Bill receipt photo attached
              </Text>
              <Text style={[styles.receiptAction, { color: palette.accent }]}>Edit</Text>
            </Pressable>
          ) : null}
        </GlassSurface>

        {/* Payer + Split Controls */}
        <GlassSurface
          variant="card"
          borderRadius={18}
          style={[styles.card, isShortScreen && { padding: 9, gap: 6 }]}
        >
          <View style={styles.splitTopRow}>
            <Pressable
              onPress={() => setPayerModalOpen(true)}
              style={[
                styles.payerPill,
                {
                  backgroundColor: palette.warmSoft,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                },
              ]}
            >
              <PersonAvatar
                name={payer ? payer.name : 'You'}
                color={payer?.avatarColor ?? palette.warm}
                size={20}
              />
              <Text style={[styles.payerText, { color: palette.warm }]}>
                Paid by {payer ? payer.name : 'You'} ▾
              </Text>
            </Pressable>

            <View style={styles.modeRow}>
              {(['equal', 'exact', 'percent'] as SplitMode[]).map((m) => {
                const active = splitMode === m;
                const label = m === 'equal' ? '=' : m === 'exact' ? '123' : '%';
                return (
                  <Pressable
                    key={m}
                    onPress={() => openModeDrawer(m)}
                    style={[
                      styles.modeBtn,
                      {
                        backgroundColor: active ? palette.accent : palette.tile,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.modeBtnText,
                        { color: active ? palette.accentInk : palette.sub },
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {members.length >= 2 && members.length <= 4 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {members.map((m) => {
                const isPayer = m.id === paidById;
                return (
                  <Pressable
                    key={`payer_${m.id}`}
                    onPress={() => setPaidById(m.id)}
                    style={[
                      styles.quickPayerChip,
                      {
                        backgroundColor: isPayer ? palette.warm : palette.tile,
                        borderColor: isPayer ? palette.warm : palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.quickPayerText,
                        { color: isPayer ? '#FFFFFF' : palette.sub },
                      ]}
                      numberOfLines={1}
                    >
                      {isPayer ? '✓ ' : ''}
                      {m.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          <Text style={[styles.splitCount, { color: palette.sub }]}>
            Split {selectedMembers.length} of {members.length} ({splitMode})
          </Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.bubblesRow}
          >
            {members.map((m) => {
              const inc = splitIds.has(m.id);
              const share = liveShares[m.id] ?? 0;
              return (
                <Pressable
                  key={m.id}
                  onPress={() => toggleSplitMember(m.id)}
                  style={[
                    styles.bubbleCard,
                    isShortScreen && { paddingVertical: 5, width: 86 },
                    {
                      backgroundColor: inc ? palette.accentSoft : palette.tile,
                      borderColor: inc ? palette.accent : 'transparent',
                      opacity: inc ? 1 : 0.55,
                    },
                  ]}
                >
                  <View>
                    <PersonAvatar name={m.name} color={m.avatarColor} size={34} />
                    {inc ? (
                      <View style={[styles.checkDot, { backgroundColor: palette.accent }]}>
                        <Text style={[styles.checkMark, { color: palette.accentInk }]}>✓</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={[styles.bubbleName, { color: palette.ink }]} numberOfLines={1}>
                    {m.name}
                  </Text>
                  <Text
                    style={[
                      styles.bubbleShare,
                      { color: inc ? palette.accent : palette.muted },
                    ]}
                  >
                    {inc ? formatMinorAmount(share, currencyCode) : 'Skip'}
                  </Text>
                </Pressable>
              );
            })}
            {trip ? (
              <Pressable
                onPress={() => setMembersModalOpen(true)}
                style={[
                  styles.bubbleCard,
                  isShortScreen && { paddingVertical: 5, width: 86 },
                  {
                    backgroundColor: 'transparent',
                    borderColor: palette.accent,
                    borderStyle: 'dashed',
                  },
                ]}
              >
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    backgroundColor: palette.accentSoft,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ fontSize: 18, fontWeight: '900', color: palette.accent }}>+</Text>
                </View>
                <Text style={[styles.bubbleName, { color: palette.accent }]} numberOfLines={1}>
                  Add
                </Text>
                <Text style={[styles.bubbleShare, { color: palette.sub }]}>
                  Member
                </Text>
              </Pressable>
            ) : null}
          </ScrollView>
        </GlassSurface>

        {/* Built-in Calculator Numpad */}
        <GlassSurface
          variant="card"
          borderRadius={18}
          style={[styles.numpadCard, isShortScreen && { padding: 8, gap: 6 }]}
        >
          <View style={[styles.numRows, isShortScreen && { gap: 4 }]}>
            {NUMPAD_ROWS.map((row, rowIdx) => (
              <View key={rowIdx} style={[styles.numRow, isShortScreen && { gap: 4 }]}>
                {row.map((key) => (
                  <Pressable
                    key={key}
                    onPress={() => tapKey(key)}
                    style={({ pressed }) => [
                      styles.numKey,
                      isShortScreen && { paddingVertical: 6 },
                      {
                        backgroundColor: palette.tile,
                        opacity: pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.numKeyText,
                        isShortScreen && { fontSize: 16 },
                        { color: palette.ink },
                      ]}
                    >
                      {key}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ))}
          </View>

          <View style={styles.saveBar}>
            {isEditing ? (
              <Pressable
                onPress={handleDeleteExpense}
                style={[
                  styles.anotherBtn,
                  isShortScreen && { paddingVertical: 10 },
                  { backgroundColor: palette.dangerSoft, borderColor: palette.danger },
                ]}
              >
                <Text style={[styles.anotherText, { color: palette.danger }]}>🗑️</Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => handleSave(true)}
                style={[
                  styles.anotherBtn,
                  isShortScreen && { paddingVertical: 10 },
                  { backgroundColor: palette.tile, borderColor: palette.border },
                ]}
              >
                <Text style={[styles.anotherText, { color: palette.ink }]}>+ Add Another</Text>
              </Pressable>
            )}
            <Pressable
              onPress={() => handleSave(false)}
              style={[
                styles.saveBtn,
                isShortScreen && { paddingVertical: 10 },
                { backgroundColor: palette.accent },
              ]}
            >
              <Text
                style={[styles.saveText, { color: palette.accentInk }]}
                numberOfLines={1}
              >
                {isEditing ? 'Update' : 'Save'} {formatMinorAmount(amountMinor, currencyCode)} •{' '}
                {customTitle.trim() || category}
              </Text>
            </Pressable>
          </View>
        </GlassSurface>
      </ScrollView>
      </KeyboardAwareContainer>

      {/* Paid By Picker Modal */}
      <Modal
        visible={payerModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPayerModalOpen(false)}
      >
        <Pressable
          style={[
            styles.modalBackdrop,
            { backgroundColor: palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)' },
          ]}
          onPress={() => setPayerModalOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 420, alignSelf: 'center' }}
          >
            <GlassSurface variant="modal" borderRadius={22} style={styles.modalCard}>
              <Text style={[styles.modalTitle, { color: palette.ink }]}>Who paid this bill?</Text>
              <ScrollView style={{ maxHeight: 280 }} contentContainerStyle={{ gap: 8 }}>
                {members.map((m) => {
                  const active = m.id === paidById;
                  return (
                    <Pressable
                      key={`modal_payer_${m.id}`}
                      onPress={() => {
                        setPaidById(m.id);
                        setPayerModalOpen(false);
                      }}
                      style={[
                        styles.tripSwitchOpt,
                        {
                          backgroundColor: active ? palette.accentSoft : palette.tile,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                        },
                      ]}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                        <PersonAvatar name={m.name} color={m.avatarColor} size={30} />
                        <Text
                          style={[
                            styles.tripSwitchText,
                            { color: active ? palette.accent : palette.ink },
                          ]}
                          numberOfLines={1}
                        >
                          {m.name}
                        </Text>
                      </View>
                      {active ? (
                        <Text style={{ color: palette.accent, fontWeight: '900', fontSize: 15 }}>
                          ✓
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
              <Pressable
                onPress={() => setPayerModalOpen(false)}
                style={[styles.modalBtn, { backgroundColor: palette.tile }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.ink }]}>Close</Text>
              </Pressable>
            </GlassSurface>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Optional Custom Note Modal */}
      <Modal
        visible={titleModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setTitleModalOpen(false)}
      >
        <KeyboardAwareContainer>
        <Pressable
          style={[
            styles.modalBackdrop,
            { backgroundColor: palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)' },
          ]}
          onPress={() => setTitleModalOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 460, alignSelf: 'center' }}
          >
            <GlassSurface variant="modal" borderRadius={22} style={styles.modalCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={[styles.modalTitle, { color: palette.ink }]}>Expense Note</Text>
              <Pressable
                onPress={() =>
                  startVoiceDictation({
                    onTranscript: (text) => setCustomTitle(text),
                    onError: (msg) =>
                      setConfirmDialog({
                        title: 'Voice Dictation',
                        message: msg,
                        hideCancel: true,
                      }),
                  })
                }
                style={[styles.currencyPill, { backgroundColor: palette.accentSoft }]}
              >
                <Text style={[styles.currencyPillText, { color: palette.accent }]}>
                  🎙️ Dictate
                </Text>
              </Pressable>
            </View>
            <TextInput
              value={customTitle}
              onChangeText={setCustomTitle}
              placeholder={`e.g. ${category} at Baga Beach`}
              placeholderTextColor={palette.muted}
              autoFocus
              style={[
                styles.input,
                { backgroundColor: palette.tile, color: palette.ink, borderColor: palette.border },
              ]}
            />
            <Pressable
              onPress={() => setTitleModalOpen(false)}
              style={[styles.modalBtn, { backgroundColor: palette.accent }]}
            >
              <Text style={[styles.modalBtnText, { color: palette.accentInk }]}>Done</Text>
            </Pressable>
            </GlassSurface>
          </Pressable>
        </Pressable>
        </KeyboardAwareContainer>
      </Modal>

      {/* Exact / Percent Split Drawer Modal */}
      <Modal
        visible={splitDrawerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSplitDrawerOpen(false)}
      >
        <KeyboardAwareContainer>
        <Pressable
          style={[
            styles.modalBackdrop,
            { backgroundColor: palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)' },
          ]}
          onPress={() => setSplitDrawerOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 460, alignSelf: 'center' }}
          >
            <GlassSurface variant="modal" borderRadius={22} style={styles.modalCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text style={[styles.modalTitle, { color: palette.ink }]}>
                {splitMode === 'exact' ? 'Exact Amounts' : 'Percentage Split (%)'}
              </Text>
              <Pressable onPress={() => openModeDrawer(splitMode, true)}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: palette.accent }}>
                  Reset Equal
                </Text>
              </Pressable>
            </View>
            {(() => {
              if (splitMode === 'exact') {
                const enteredMinor = selectedMembers.reduce((acc, m) => {
                  try {
                    return acc + toMinorUnits(exactInputs[m.id] || '0', currencyCode);
                  } catch {
                    return acc;
                  }
                }, 0);
                const diff = amountMinor - enteredMinor;
                const statusColor =
                  diff === 0 ? palette.accent : diff > 0 ? palette.warm : palette.danger;
                const statusText =
                  diff === 0
                    ? '✓ Balanced'
                    : diff > 0
                      ? `${formatMinorAmount(diff, currencyCode)} left`
                      : `Over by ${formatMinorAmount(-diff, currencyCode)}`;
                return (
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={[styles.modalSub, { color: palette.sub }]}>
                      Total: {formatMinorAmount(amountMinor, currencyCode)}
                    </Text>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: statusColor }}>
                      {statusText}
                    </Text>
                  </View>
                );
              }
              const totalBp = selectedMembers.reduce((acc, m) => {
                const pct = Number.parseFloat(percentInputs[m.id] || '0');
                return acc + (Number.isFinite(pct) ? Math.round(pct * 100) : 0);
              }, 0);
              const bpDiff = 10000 - totalBp;
              const statusColor =
                bpDiff === 0 ? palette.accent : bpDiff > 0 ? palette.warm : palette.danger;
              const statusText =
                bpDiff === 0
                  ? '✓ 100%'
                  : bpDiff > 0
                    ? `${(bpDiff / 100).toFixed(1)}% left`
                    : `${(-bpDiff / 100).toFixed(1)}% over`;
              return (
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={[styles.modalSub, { color: palette.sub }]}>
                    Total: {formatMinorAmount(amountMinor, currencyCode)}
                  </Text>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: statusColor }}>
                    {statusText}
                  </Text>
                </View>
              );
            })()}
            <ScrollView style={{ maxHeight: 260 }}>
              {selectedMembers.map((m) => (
                <View key={m.id} style={styles.drawerRow}>
                  <Text style={[styles.drawerName, { color: palette.ink }]}>{m.name}</Text>
                  <TextInput
                    value={
                      splitMode === 'exact'
                        ? exactInputs[m.id] ?? ''
                        : percentInputs[m.id] ?? ''
                    }
                    onChangeText={(val) => {
                      if (splitMode === 'exact') {
                        setExactInputs((prev) => ({ ...prev, [m.id]: val }));
                      } else {
                        setPercentInputs((prev) => ({ ...prev, [m.id]: val }));
                      }
                    }}
                    keyboardType="decimal-pad"
                    placeholder={splitMode === 'exact' ? '0.00' : '0'}
                    placeholderTextColor={palette.muted}
                    style={[
                      styles.drawerInput,
                      {
                        backgroundColor: palette.tile,
                        color: palette.ink,
                        borderColor: palette.border,
                      },
                    ]}
                  />
                </View>
              ))}
            </ScrollView>
            <Pressable
              onPress={() => setSplitDrawerOpen(false)}
              style={[styles.modalBtn, { backgroundColor: palette.accent }]}
            >
              <Text style={[styles.modalBtnText, { color: palette.accentInk }]}>
                Apply {splitMode === 'exact' ? 'Exact' : '%'} Split
              </Text>
            </Pressable>
            </GlassSurface>
          </Pressable>
        </Pressable>
        </KeyboardAwareContainer>
      </Modal>
      {/* Switch Trip Modal */}
      <Modal
        visible={tripPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setTripPickerOpen(false)}
      >
        <KeyboardAwareContainer>
        <Pressable
          style={[
            styles.modalBackdrop,
            { backgroundColor: palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)' },
          ]}
          onPress={() => setTripPickerOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 460, alignSelf: 'center' }}
          >
            <GlassSurface variant="modal" borderRadius={22} style={styles.modalCard}>
            <Text style={[styles.modalTitle, { color: palette.ink }]}>Switch Trip</Text>
            <ScrollView style={{ maxHeight: 280 }}>
              {allTrips.map((t) => {
                const active = t.id === activeTripId;
                return (
                  <Pressable
                    key={t.id}
                    onPress={() => {
                      setActiveTripId(t.id);
                      setTripPickerOpen(false);
                    }}
                    style={[
                      styles.tripSwitchOpt,
                      {
                        backgroundColor: active ? palette.accentSoft : palette.tile,
                      },
                    ]}
                  >
                    <Text style={[styles.tripSwitchText, { color: palette.ink }]}>
                      {t.emoji} {t.title} ({t.defaultCurrency})
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            </GlassSurface>
          </Pressable>
        </Pressable>
        </KeyboardAwareContainer>
      </Modal>

      {/* Receipt Source Modal */}
      <Modal
        visible={receiptModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setReceiptModalOpen(false)}
      >
        <KeyboardAwareContainer>
        <Pressable
          style={[
            styles.modalBackdrop,
            { backgroundColor: palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)' },
          ]}
          onPress={() => setReceiptModalOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 460, alignSelf: 'center' }}
          >
            <GlassSurface variant="modal" borderRadius={22} style={styles.modalCard}>
            <Text style={[styles.modalTitle, { color: palette.ink }]}>
              Expense Receipt Photo
            </Text>
            {receiptUri ? (
              <Image
                source={{ uri: receiptUri }}
                style={styles.receiptPreviewLarge}
                resizeMode="contain"
              />
            ) : null}
            <Pressable
              onPress={async () => {
                setReceiptModalOpen(false);
                try {
                  const uri = await pickReceiptFromCamera();
                  if (uri) setReceiptUri(uri);
                } catch (err) {
                  setConfirmDialog({
                    title: 'Camera Error',
                    message: err instanceof Error ? err.message : 'Unable to capture receipt.',
                    hideCancel: true,
                  });
                }
              }}
              style={[styles.tripSwitchOpt, { backgroundColor: palette.tile }]}
            >
              <Text style={[styles.tripSwitchText, { color: palette.ink }]}>
                📸 Snap Receipt Photo
              </Text>
            </Pressable>
            <Pressable
              onPress={async () => {
                setReceiptModalOpen(false);
                try {
                  const uri = await pickReceiptFromGallery();
                  if (uri) setReceiptUri(uri);
                } catch (err) {
                  setConfirmDialog({
                    title: 'Gallery Error',
                    message: err instanceof Error ? err.message : 'Unable to pick receipt image.',
                    hideCancel: true,
                  });
                }
              }}
              style={[styles.tripSwitchOpt, { backgroundColor: palette.tile }]}
            >
              <Text style={[styles.tripSwitchText, { color: palette.ink }]}>
                🖼️ Pick from Gallery
              </Text>
            </Pressable>
            <Pressable
              onPress={async () => {
                setReceiptModalOpen(false);
                const snaps = await listScrapbookEntries();
                setScrapbookSnaps(snaps);
                setScrapbookPickOpen(true);
              }}
              style={[styles.tripSwitchOpt, { backgroundColor: palette.accentSoft }]}
            >
              <Text style={[styles.tripSwitchText, { color: palette.accent }]}>
                📷 Pick from Scrapbook Snaps
              </Text>
            </Pressable>
            {receiptUri && !linkedScrapbookId ? (
              <View
                style={[
                  styles.tripSwitchOpt,
                  {
                    backgroundColor: palette.tile,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  },
                ]}
              >
                <Text style={[styles.tripSwitchText, { color: palette.ink, flex: 1 }]}>
                  📷 Also save photo to Memories
                </Text>
                <Switch
                  value={saveToMemories}
                  onValueChange={setSaveToMemories}
                  trackColor={{ false: palette.border, true: palette.accent }}
                />
              </View>
            ) : linkedScrapbookId ? (
              <View style={[styles.tripSwitchOpt, { backgroundColor: palette.accentSoft }]}>
                <Text style={[styles.tripSwitchText, { color: palette.accent }]}>
                  ✓ Linked to Trip Memory
                </Text>
              </View>
            ) : null}
            {receiptUri ? (
              <Pressable
                onPress={() => {
                  setReceiptUri(null);
                  setReceiptModalOpen(false);
                }}
                style={[styles.tripSwitchOpt, { backgroundColor: palette.dangerSoft }]}
              >
                <Text style={[styles.tripSwitchText, { color: palette.danger }]}>
                  🗑️ Remove Receipt
                </Text>
              </Pressable>
            ) : null}
            </GlassSurface>
          </Pressable>
        </Pressable>
        </KeyboardAwareContainer>
      </Modal>

      {/* Pick Receipt from Scrapbook Modal */}
      <Modal
        visible={scrapbookPickOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setScrapbookPickOpen(false)}
      >
        <KeyboardAwareContainer>
        <Pressable
          style={[
            styles.modalBackdrop,
            { backgroundColor: palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)' },
          ]}
          onPress={() => setScrapbookPickOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 460, alignSelf: 'center' }}
          >
            <GlassSurface variant="modal" borderRadius={22} style={styles.modalCard}>
            <Text style={[styles.modalTitle, { color: palette.ink }]}>
              Choose Scrapbook Photo
            </Text>
            <ScrollView style={{ maxHeight: 300 }}>
              {scrapbookSnaps.length === 0 ? (
                <Text style={[styles.modalSub, { color: palette.muted }]}>
                  No Scrapbook snaps found yet.
                </Text>
              ) : (
                scrapbookSnaps.map((snap) => (
                  <Pressable
                    key={snap.id}
                    onPress={() => {
                      setReceiptUri(snap.imageUri);
                      setLinkedScrapbookId(snap.id);
                      setScrapbookPickOpen(false);
                    }}
                    style={[styles.receiptBar, { backgroundColor: palette.tile, marginBottom: 8 }]}
                  >
                    <Image
                      source={{ uri: snap.imageUri }}
                      style={styles.receiptThumb}
                      resizeMode="cover"
                    />
                    <Text style={[styles.receiptLabel, { color: palette.ink }]} numberOfLines={1}>
                      {snap.title}
                    </Text>
                    <Text style={[styles.receiptAction, { color: palette.accent }]}>Use</Text>
                  </Pressable>
                ))
              )}
            </ScrollView>
            </GlassSurface>
          </Pressable>
        </Pressable>
        </KeyboardAwareContainer>
      </Modal>

      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />

      <TripMembersModal
        visible={membersModalOpen}
        trip={trip}
        onUpdated={async () => {
          if (!activeTripId) return;
          const nextMembers = await getTripMembers(activeTripId);
          setMembers(nextMembers);
          setSplitIds((prev) => {
            const next = new Set(prev);
            for (const m of nextMembers) next.add(m.id);
            return next;
          });
        }}
        onClose={() => setMembersModalOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  closeText: { fontSize: 13, fontWeight: '800' },
  tripPill: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  tripPillText: { fontSize: 12, fontWeight: '800' },
  currencyPill: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    flexShrink: 0,
  },
  currencyPillText: { fontSize: 12, fontWeight: '800' },
  body: {
    flexGrow: 1,
    paddingTop: 4,
    paddingBottom: 14,
    justifyContent: 'flex-start',
    gap: 10,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 11,
    gap: 8,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 6,
  },
  amountSymbol: { fontSize: 20, fontWeight: '800' },
  amountDigits: { fontSize: 32, fontWeight: '900', fontVariant: ['tabular-nums'] },
  catRow: { gap: 6, paddingHorizontal: 2 },
  catChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: RADII.pill },
  catText: { fontSize: 12, fontWeight: '700' },
  splitTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  payerPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  payerText: { fontSize: 12, fontWeight: '800' },
  quickPayerChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  quickPayerText: { fontSize: 11.5, fontWeight: '700' },
  modeRow: { flexDirection: 'row', gap: 4 },
  modeBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  modeBtnText: { fontSize: 11, fontWeight: '800' },
  splitCount: { fontSize: 11, fontWeight: '700' },
  bubblesRow: { gap: 7 },
  bubbleCard: {
    width: 84,
    paddingVertical: 7,
    paddingHorizontal: 5,
    borderRadius: 15,
    borderWidth: 1.5,
    alignItems: 'center',
    gap: 3,
  },
  checkDot: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMark: { fontSize: 10, fontWeight: '900' },
  bubbleName: { fontSize: 11, fontWeight: '800' },
  bubbleShare: { fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  numpadCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  numRows: { gap: 6 },
  numRow: { flexDirection: 'row', gap: 6 },
  numKey: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numKeyText: { fontSize: 18, fontWeight: '800' },
  saveBar: { flexDirection: 'row', gap: 8 },
  anotherBtn: {
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
  },
  anotherText: { fontSize: 12, fontWeight: '800' },
  saveBtn: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 10,
    paddingVertical: 13,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: { fontSize: 13, fontWeight: '900' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  modalTitle: { fontSize: 16, fontWeight: '800' },
  modalSub: { fontSize: 12 },
  input: {
    borderRadius: RADII.tile,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
  },
  modalBtn: { paddingVertical: 12, borderRadius: RADII.tile, alignItems: 'center' },
  modalBtnText: { fontSize: 13, fontWeight: '800' },
  drawerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 12,
  },
  drawerName: { fontSize: 13, fontWeight: '700', flex: 1 },
  drawerInput: {
    width: 110,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    textAlign: 'right',
    fontSize: 14,
    fontWeight: '700',
  },
  tripSwitchOpt: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 8,
  },
  tripSwitchText: {
    fontSize: 13,
    fontWeight: '700',
  },
  receiptBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 12,
  },
  receiptThumb: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: '#1C1917',
  },
  receiptLabel: { flex: 1, minWidth: 0, fontSize: 12, fontWeight: '700' },
  receiptAction: { fontSize: 12, fontWeight: '800' },
  receiptPreviewLarge: {
    width: '100%',
    height: 180,
    borderRadius: 12,
    backgroundColor: '#1C1917',
  },
});
