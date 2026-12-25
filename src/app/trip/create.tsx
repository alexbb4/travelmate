import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton } from '@/components/BackButton';
import { ConfirmDialog, type ConfirmDialogState } from '@/components/ConfirmDialog';
import { GlassSurface } from '@/components/GlassSurface';
import { KeyboardAwareContainer } from '@/components/KeyboardAwareContainer';
import { LiquidBackdrop } from '@/components/LiquidBackdrop';
import { MonthCalendar } from '@/components/MonthCalendar';
import { PersonAvatar } from '@/components/PersonAvatar';
import {
  applyTripMemberUpdate,
  createPerson,
  createTrip,
  deleteTrip,
  getTripById,
  getTripMembers,
  listPeople,
  listTripExpenses,
  updateTrip,
  type Person,
} from '@/db/repository';
import { CURRENCIES, getCurrencyInfo, toMinorUnits } from '@/domain/currency';
import type { ExpenseRecord } from '@/domain/settlement';
import type { AddMemberStrategy, RemoveMemberStrategy } from '@/domain/tripReconcile';
import { useAppTheme } from '@/theme/ThemeProvider';
import { useResponsive } from '@/theme/responsive';
import { RADII } from '@/theme/tokens';

const TRIP_EMOJIS = ['🌴', '✈️', '🏔️', '🚗', '🏖️', '🏕️', '🚆', '🎉'];

export default function CreateOrEditTripScreen() {
  const { palette, defaultCurrency } = useAppTheme();
  const { formMaxWidth, horizontalPadding } = useResponsive();
  const router = useRouter();
  const { tripId } = useLocalSearchParams<{ tripId?: string }>();
  const isEditing = Boolean(tripId);

  const [title, setTitle] = useState('');
  const [emoji, setEmoji] = useState('🌴');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [currency, setCurrency] = useState(defaultCurrency);
  const [budgetCap, setBudgetCap] = useState('');
  const [currencyModalOpen, setCurrencyModalOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(true);

  const [people, setPeople] = useState<Person[]>([]);
  const [pickedIds, setPickedIds] = useState<Set<string>>(new Set(['self']));
  const [initialMemberIds, setInitialMemberIds] = useState<Set<string>>(new Set(['self']));
  const [existingExpenses, setExistingExpenses] = useState<ExpenseRecord[]>([]);

  const [addPersonOpen, setAddPersonOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newUpiId, setNewUpiId] = useState('');

  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [addStrategy, setAddStrategy] = useState<AddMemberStrategy>('include_equal');
  const [removeStrategy, setRemoveStrategy] =
    useState<RemoveMemberStrategy>('resplit_remaining');
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  useEffect(() => {
    if (!tripId) {
      listPeople().then((rows) => {
        setPeople(rows);
        setPickedIds(new Set(['self']));
        setInitialMemberIds(new Set(['self']));
      });
      return;
    }

    Promise.all([
      listPeople(),
      getTripById(tripId),
      getTripMembers(tripId),
      listTripExpenses(tripId),
    ]).then(([allPeople, trip, members, expenses]) => {
      setPeople(allPeople);
      if (trip) {
        setTitle(trip.title);
        setEmoji(trip.emoji);
        setStartDate(trip.startDate ?? '');
        setEndDate(trip.endDate ?? '');
        setCurrency(trip.defaultCurrency);
        if (trip.budgetCapMinor && trip.budgetCapMinor > 0) {
          const decimals = getCurrencyInfo(trip.defaultCurrency).decimals;
          const major = trip.budgetCapMinor / Math.pow(10, decimals);
          setBudgetCap(String(major));
        }
      }
      const memberSet = new Set(members.map((m) => m.id));
      memberSet.add('self');
      setPickedIds(memberSet);
      setInitialMemberIds(new Set(memberSet));
      setExistingExpenses(expenses);
    });
  }, [tripId]);

  const addedIds = useMemo(
    () => Array.from(pickedIds).filter((id) => !initialMemberIds.has(id)),
    [pickedIds, initialMemberIds]
  );

  const removedIds = useMemo(
    () => Array.from(initialMemberIds).filter((id) => !pickedIds.has(id)),
    [pickedIds, initialMemberIds]
  );

  const affectedRemoveExpenses = useMemo(() => {
    if (removedIds.length === 0) return 0;
    const remSet = new Set(removedIds);
    return existingExpenses.filter((e) =>
      e.splits.some((s) => remSet.has(s.personId))
    ).length;
  }, [existingExpenses, removedIds]);

  const toggleMember = (person: Person) => {
    if (person.isSelf) return;
    setPickedIds((prev) => {
      const next = new Set(prev);
      if (next.has(person.id)) next.delete(person.id);
      else next.add(person.id);
      return next;
    });
  };

  const handleAddPerson = async () => {
    if (!newName.trim()) {
      setConfirmDialog({
        title: 'Name required',
        message: 'Enter a name for this contact.',
        hideCancel: true,
      });
      return;
    }
    const created = await createPerson({
      name: newName,
      phone: newPhone,
      email: newEmail,
      upiId: newUpiId,
    });
    setPeople((prev) => [...prev, created]);
    setPickedIds((prev) => new Set(prev).add(created.id));
    setNewName('');
    setNewPhone('');
    setNewEmail('');
    setNewUpiId('');
    setAddPersonOpen(false);
  };

  const persistTripChanges = async (
    chosenAdd: AddMemberStrategy,
    chosenRemove: RemoveMemberStrategy
  ) => {
    const parsedCap = budgetCap.trim() ? toMinorUnits(budgetCap, currency) : 0;
    const budgetCapMinor = parsedCap > 0 ? parsedCap : null;

    if (!tripId) {
      const trip = await createTrip({
        title,
        emoji,
        startDate: startDate || null,
        endDate: endDate || null,
        defaultCurrency: currency,
        budgetCapMinor,
        memberIds: Array.from(pickedIds),
      });
      router.replace({ pathname: '/expense/add', params: { tripId: trip.id } });
      return;
    }

    await updateTrip(tripId, {
      title,
      emoji,
      startDate: startDate || null,
      endDate: endDate || null,
      defaultCurrency: currency,
      budgetCapMinor,
    });
    await applyTripMemberUpdate({
      tripId,
      nextMemberIds: Array.from(pickedIds),
      addStrategy: chosenAdd,
      removeStrategy: chosenRemove,
    });
    router.back();
  };

  const handleSaveTrip = async () => {
    if (!title.trim()) {
      setConfirmDialog({
        title: 'Trip name required',
        message: 'Give your travel pass a short name.',
        hideCancel: true,
      });
      return;
    }

    if (
      isEditing &&
      existingExpenses.length > 0 &&
      (addedIds.length > 0 || affectedRemoveExpenses > 0)
    ) {
      setReconcileOpen(true);
      return;
    }

    await persistTripChanges('future_only', 'keep_as_is');
  };

  const handleDeleteTrip = () => {
    if (!tripId) return;
    setConfirmDialog({
      title: 'Delete Trip?',
      message: `Delete "${title}" and all its expenses & settlements? Linked Scrapbook photos will be kept as Everyday entries.`,
      confirmLabel: 'Delete Trip',
      destructive: true,
      onConfirm: async () => {
        await deleteTrip(tripId);
        router.replace('/(tabs)/trips');
      },
    });
  };

  const peopleNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of people) map[p.id] = p.name;
    return map;
  }, [people]);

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
        <Text style={[styles.headerTitle, { color: palette.ink }]}>
          {isEditing ? 'Edit Trip' : 'New Trip'}
        </Text>
        <Pressable
          onPress={handleSaveTrip}
          style={[styles.pillBtn, { backgroundColor: palette.accent }]}
        >
          <Text style={[styles.pillBtnText, { color: palette.accentInk }]}>
            {isEditing ? 'Save' : 'Create'}
          </Text>
        </Pressable>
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
        {/* Trip Details Card */}
        <GlassSurface variant="card" borderRadius={18} style={styles.card}>
          <Text style={[styles.sectionLabel, { color: palette.muted }]}>
            TRIP DETAILS
            {isEditing && existingExpenses.length > 0
              ? ` • ${existingExpenses.length} BILLS`
              : ''}
          </Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.emojiRow}
          >
            {TRIP_EMOJIS.map((em) => {
              const active = em === emoji;
              return (
                <Pressable
                  key={em}
                  onPress={() => setEmoji(em)}
                  style={[
                    styles.emojiChip,
                    {
                      backgroundColor: active ? palette.accentSoft : palette.tile,
                      borderColor: active ? palette.accent : 'transparent',
                    },
                  ]}
                >
                  <Text style={styles.emojiText}>{em}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Trip name (e.g. Goa Weekend)"
            placeholderTextColor={palette.muted}
            style={[
              styles.input,
              {
                backgroundColor: palette.tile,
                color: palette.ink,
                borderColor: palette.border,
              },
            ]}
          />

          <View style={styles.rowTwo}>
            <Pressable
              onPress={() => setCalendarOpen((o) => !o)}
              style={[
                styles.input,
                styles.half,
                {
                  backgroundColor: palette.tile,
                  borderColor: startDate ? palette.accent : palette.border,
                },
              ]}
            >
              <Text style={{ fontSize: 10, fontWeight: '800', color: palette.muted }}>
                START DATE
              </Text>
              <Text style={{ fontSize: 13, fontWeight: '800', color: startDate ? palette.ink : palette.muted, marginTop: 2 }}>
                {startDate || 'Tap on calendar'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setCalendarOpen((o) => !o)}
              style={[
                styles.input,
                styles.half,
                {
                  backgroundColor: palette.tile,
                  borderColor: endDate ? palette.accent : palette.border,
                },
              ]}
            >
              <Text style={{ fontSize: 10, fontWeight: '800', color: palette.muted }}>
                END DATE
              </Text>
              <Text style={{ fontSize: 13, fontWeight: '800', color: endDate ? palette.ink : palette.muted, marginTop: 2 }}>
                {endDate || 'Tap 2nd date'}
              </Text>
            </Pressable>
          </View>

          {calendarOpen ? (
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: palette.sub }}>
                  1st tap sets Start Date • 2nd tap sets End Date
                </Text>
                {(startDate || endDate) ? (
                  <Pressable
                    onPress={() => {
                      setStartDate('');
                      setEndDate('');
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '800', color: palette.danger }}>
                      Clear
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              <MonthCalendar
                mode="range"
                startDate={startDate}
                endDate={endDate}
                onChangeRange={(s, e) => {
                  setStartDate(s);
                  setEndDate(e);
                }}
              />
            </View>
          ) : null}

          <Pressable
            onPress={() => setCurrencyModalOpen(true)}
            style={[
              styles.currencyRow,
              { backgroundColor: palette.accentSoft, borderColor: palette.accent },
            ]}
          >
            <Text style={[styles.currencyLabel, { color: palette.accent }]}>
              Default Trip Currency
            </Text>
            <Text style={[styles.currencyVal, { color: palette.accent }]}>
              {currency} ▾
            </Text>
          </Pressable>

          <TextInput
            value={budgetCap}
            onChangeText={setBudgetCap}
            keyboardType="decimal-pad"
            placeholder={`🎯 Optional Budget Cap in ${currency} (e.g. 25000)`}
            placeholderTextColor={palette.muted}
            style={[
              styles.input,
              {
                backgroundColor: palette.tile,
                color: palette.ink,
                borderColor: palette.border,
              },
            ]}
          />
        </GlassSurface>

        {/* Hybrid People Picker Card */}
        <GlassSurface variant="card" borderRadius={18} style={styles.card}>
          <View style={styles.peopleHeader}>
            <View>
              <Text style={[styles.peopleTitle, { color: palette.ink }]}>
                Saved People ({pickedIds.size} in trip)
              </Text>
              <Text style={[styles.peopleSub, { color: palette.muted }]}>
                Tap to add/remove from this trip
              </Text>
            </View>
            <Pressable
              onPress={() => setAddPersonOpen(true)}
              style={[styles.addInlineBtn, { backgroundColor: palette.warmSoft }]}
            >
              <Text style={[styles.addInlineText, { color: palette.warm }]}>+ Add</Text>
            </Pressable>
          </View>

          <View style={styles.peopleList}>
            {people.map((person) => {
              const selected = pickedIds.has(person.id);
              const subtitle = person.isSelf
                ? 'Owner (Yourself)'
                : [person.phone, person.email].filter(Boolean).join(' • ') ||
                  'No contact info';
              return (
                <Pressable
                  key={person.id}
                  onPress={() => toggleMember(person)}
                  style={[
                    styles.personRow,
                    {
                      backgroundColor: selected ? palette.accentSoft : palette.tile,
                      borderColor: selected ? palette.accent : 'transparent',
                    },
                  ]}
                >
                  <View style={styles.personLeft}>
                    <PersonAvatar name={person.name} color={person.avatarColor} size={34} />
                    <View style={styles.personMeta}>
                      <Text style={[styles.personName, { color: palette.ink }]}>
                        {person.name}
                      </Text>
                      <Text
                        style={[styles.personSub, { color: palette.sub }]}
                        numberOfLines={1}
                      >
                        {subtitle}
                      </Text>
                    </View>
                  </View>
                  <View
                    style={[
                      styles.joinBadge,
                      {
                        backgroundColor: selected ? palette.accent : palette.card,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.joinText,
                        { color: selected ? palette.accentInk : palette.muted },
                      ]}
                    >
                      {selected ? 'Joined' : 'Add'}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </GlassSurface>

        {isEditing ? (
          <Pressable
            onPress={handleDeleteTrip}
            style={[
              styles.deleteTripBtn,
              { backgroundColor: palette.dangerSoft, borderColor: palette.danger },
            ]}
          >
            <Text style={[styles.deleteTripText, { color: palette.danger }]}>
              🗑️ Delete Trip & Its Expenses
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
      </KeyboardAwareContainer>

      {/* Reconcile Existing Bills Sheet */}
      <Modal
        visible={reconcileOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setReconcileOpen(false)}
      >
        <Pressable
          style={styles.sheetBackdrop}
          onPress={() => setReconcileOpen(false)}
        >
          <Pressable
            style={[
              styles.sheetCard,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={[styles.handle, { backgroundColor: palette.border }]} />
            <Text style={[styles.modalTitle, { color: palette.ink }]}>
              Update Existing Trip Bills?
            </Text>

            {addedIds.length > 0 ? (
              <View style={styles.reconcileSection}>
                <Text style={[styles.modalSub, { color: palette.sub }]}>
                  Added:{' '}
                  <Text style={{ fontWeight: '800', color: palette.ink }}>
                    {addedIds.map((id) => peopleNameMap[id] ?? id).join(', ')}
                  </Text>
                  . This trip already has {existingExpenses.length} items.
                </Text>

                <Pressable
                  onPress={() => setAddStrategy('include_equal')}
                  style={[
                    styles.choiceBox,
                    {
                      backgroundColor:
                        addStrategy === 'include_equal'
                          ? palette.accentSoft
                          : palette.tile,
                      borderColor:
                        addStrategy === 'include_equal' ? palette.accent : 'transparent',
                    },
                  ]}
                >
                  <Text style={[styles.choiceTitle, { color: palette.ink }]}>
                    ✓ Include this user for existing items
                  </Text>
                  <Text style={[styles.choiceSub, { color: palette.sub }]}>
                    Re-splits existing equal bills to include them
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => setAddStrategy('future_only')}
                  style={[
                    styles.choiceBox,
                    {
                      backgroundColor:
                        addStrategy === 'future_only' ? palette.accentSoft : palette.tile,
                      borderColor:
                        addStrategy === 'future_only' ? palette.accent : 'transparent',
                    },
                  ]}
                >
                  <Text style={[styles.choiceTitle, { color: palette.ink }]}>
                    Keep past items as-is
                  </Text>
                  <Text style={[styles.choiceSub, { color: palette.sub }]}>
                    Only include them in new bills added from now on
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {affectedRemoveExpenses > 0 ? (
              <View style={styles.reconcileSection}>
                <Text style={[styles.modalSub, { color: palette.sub }]}>
                  Removed:{' '}
                  <Text style={{ fontWeight: '800', color: palette.ink }}>
                    {removedIds.map((id) => peopleNameMap[id] ?? id).join(', ')}
                  </Text>{' '}
                  (appears in {affectedRemoveExpenses} existing bills).
                </Text>

                <Pressable
                  onPress={() => setRemoveStrategy('resplit_remaining')}
                  style={[
                    styles.choiceBox,
                    {
                      backgroundColor:
                        removeStrategy === 'resplit_remaining'
                          ? palette.accentSoft
                          : palette.tile,
                      borderColor:
                        removeStrategy === 'resplit_remaining'
                          ? palette.accent
                          : 'transparent',
                    },
                  ]}
                >
                  <Text style={[styles.choiceTitle, { color: palette.ink }]}>
                    ✓ Share splits among remaining users
                  </Text>
                  <Text style={[styles.choiceSub, { color: palette.sub }]}>
                    Redistributes their share across remaining participants
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => setRemoveStrategy('keep_as_is')}
                  style={[
                    styles.choiceBox,
                    {
                      backgroundColor:
                        removeStrategy === 'keep_as_is'
                          ? palette.accentSoft
                          : palette.tile,
                      borderColor:
                        removeStrategy === 'keep_as_is' ? palette.accent : 'transparent',
                    },
                  ]}
                >
                  <Text style={[styles.choiceTitle, { color: palette.ink }]}>
                    Keep existing splits as-is
                  </Text>
                  <Text style={[styles.choiceSub, { color: palette.sub }]}>
                    Past balances remain unchanged; excluded from future bills
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setReconcileOpen(false)}
                style={[styles.modalBtn, { backgroundColor: palette.tile }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.ink }]}>Back</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  setReconcileOpen(false);
                  await persistTripChanges(addStrategy, removeStrategy);
                }}
                style={[styles.modalBtn, { backgroundColor: palette.accent }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.accentInk }]}>
                  Apply & Save
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Currency Picker Modal */}
      <Modal
        visible={currencyModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCurrencyModalOpen(false)}
      >
        <Pressable
          style={[
            styles.modalBackdrop,
            { backgroundColor: palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)' },
          ]}
          onPress={() => setCurrencyModalOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 460, alignSelf: 'center' }}
          >
            <GlassSurface variant="modal" borderRadius={22} style={styles.modalCard}>
            <Text style={[styles.modalTitle, { color: palette.ink }]}>
              Select Currency
            </Text>
            <ScrollView style={styles.currencyList}>
              {CURRENCIES.map((c) => (
                <Pressable
                  key={c.code}
                  onPress={() => {
                    setCurrency(c.code);
                    setCurrencyModalOpen(false);
                  }}
                  style={[
                    styles.currencyOption,
                    {
                      backgroundColor:
                        currency === c.code ? palette.accentSoft : palette.tile,
                    },
                  ]}
                >
                  <Text style={[styles.currencyOptText, { color: palette.ink }]}>
                    {c.code} ({c.symbol}) — {c.name}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            </GlassSurface>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Quick-Add Person Modal */}
      <Modal
        visible={addPersonOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAddPersonOpen(false)}
      >
        <KeyboardAwareContainer>
        <Pressable
          style={[
            styles.modalBackdrop,
            { backgroundColor: palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)' },
          ]}
          onPress={() => setAddPersonOpen(false)}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            bounces={false}
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', width: '100%' }}
          >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 460, alignSelf: 'center' }}
          >
            <GlassSurface variant="modal" borderRadius={22} style={styles.modalCard}>
            <Text style={[styles.modalTitle, { color: palette.ink }]}>
              Quick Add Person
            </Text>
            <Text style={[styles.modalSub, { color: palette.sub }]}>
              Saved to Global People for future trips too.
            </Text>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="Name (required)"
              placeholderTextColor={palette.muted}
              style={[
                styles.input,
                { backgroundColor: palette.tile, color: palette.ink, borderColor: palette.border },
              ]}
            />
            <TextInput
              value={newPhone}
              onChangeText={setNewPhone}
              placeholder="WhatsApp phone (optional)"
              keyboardType="phone-pad"
              placeholderTextColor={palette.muted}
              style={[
                styles.input,
                { backgroundColor: palette.tile, color: palette.ink, borderColor: palette.border },
              ]}
            />
            <TextInput
              value={newEmail}
              onChangeText={setNewEmail}
              placeholder="Email (optional)"
              keyboardType="email-address"
              autoCapitalize="none"
              placeholderTextColor={palette.muted}
              style={[
                styles.input,
                { backgroundColor: palette.tile, color: palette.ink, borderColor: palette.border },
              ]}
            />
            <TextInput
              value={newUpiId}
              onChangeText={setNewUpiId}
              placeholder="UPI ID (optional, e.g. name@okicici)"
              autoCapitalize="none"
              placeholderTextColor={palette.muted}
              style={[
                styles.input,
                { backgroundColor: palette.tile, color: palette.ink, borderColor: palette.border },
              ]}
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setAddPersonOpen(false)}
                style={[styles.modalBtn, { backgroundColor: palette.tile }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.ink }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleAddPerson}
                style={[styles.modalBtn, { backgroundColor: palette.accent }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.accentInk }]}>
                  Save & Add
                </Text>
              </Pressable>
            </View>
            </GlassSurface>
          </Pressable>
          </ScrollView>
        </Pressable>
        </KeyboardAwareContainer>
      </Modal>

      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pillBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  pillBtnText: { fontSize: 12, fontWeight: '700' },
  headerTitle: { fontSize: 15, fontWeight: '800' },
  scroll: { paddingBottom: 24, gap: 14 },
  card: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 12 },
  sectionLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  emojiRow: { gap: 8 },
  emojiChip: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiText: { fontSize: 19 },
  input: {
    borderRadius: RADII.tile,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    fontWeight: '600',
  },
  rowTwo: { flexDirection: 'row', gap: 10 },
  half: { flex: 1, minWidth: 0 },
  currencyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: RADII.tile,
    borderWidth: 1,
  },
  currencyLabel: { fontSize: 13, fontWeight: '700' },
  currencyVal: { fontSize: 13, fontWeight: '900' },
  peopleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  peopleTitle: { fontSize: 13, fontWeight: '800' },
  peopleSub: { fontSize: 11, marginTop: 2 },
  addInlineBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: RADII.pill },
  addInlineText: { fontSize: 12, fontWeight: '800' },
  peopleList: { gap: 8 },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
    borderRadius: RADII.tile,
    borderWidth: 1,
    gap: 10,
  },
  personLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  personMeta: { flex: 1 },
  personName: { fontSize: 13, fontWeight: '800' },
  personSub: { fontSize: 11 },
  joinBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: RADII.pill },
  joinText: { fontSize: 11, fontWeight: '800' },
  deleteTripBtn: {
    borderRadius: RADII.tile,
    borderWidth: 1,
    paddingVertical: 14,
    alignItems: 'center',
  },
  deleteTripText: { fontSize: 13, fontWeight: '800' },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
    padding: 12,
  },
  sheetCard: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    borderRadius: RADII.card + 4,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  reconcileSection: { gap: 8 },
  choiceBox: {
    borderRadius: RADII.tile,
    borderWidth: 1.5,
    padding: 12,
    gap: 2,
  },
  choiceTitle: { fontSize: 13, fontWeight: '800' },
  choiceSub: { fontSize: 11 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 18,
    gap: 10,
  },
  modalTitle: { fontSize: 16, fontWeight: '800' },
  modalSub: { fontSize: 12, lineHeight: 17 },
  currencyList: { maxHeight: 320 },
  currencyOption: { padding: 12, borderRadius: 12, marginBottom: 6 },
  currencyOptText: { fontSize: 13, fontWeight: '700' },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  modalBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: RADII.tile,
    alignItems: 'center',
  },
  modalBtnText: { fontSize: 13, fontWeight: '800' },
});
