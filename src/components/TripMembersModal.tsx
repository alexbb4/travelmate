import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { GlassSurface } from '@/components/GlassSurface';
import { KeyboardAwareContainer } from '@/components/KeyboardAwareContainer';
import { PersonAvatar } from '@/components/PersonAvatar';
import {
  applyTripMemberUpdate,
  createPerson,
  getTripMembers,
  listPeople,
  listTripExpenses,
  type Person,
  type Trip,
} from '@/db/repository';
import type { ExpenseRecord } from '@/domain/settlement';
import type { AddMemberStrategy, RemoveMemberStrategy } from '@/domain/tripReconcile';
import { useAppTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

interface TripMembersModalProps {
  visible: boolean;
  trip: Trip | null;
  onUpdated: () => Promise<void> | void;
  onClose: () => void;
}

type PendingMemberChange =
  | { kind: 'add'; person: Person; nextIds: string[] }
  | { kind: 'remove'; person: Person; nextIds: string[] };

export function TripMembersModal({
  visible,
  trip,
  onUpdated,
  onClose,
}: TripMembersModalProps) {
  const { palette, themeSpec } = useAppTheme();
  const useGlass = themeSpec.surface.useBlur;

  const [members, setMembers] = useState<Person[]>([]);
  const [allPeople, setAllPeople] = useState<Person[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingChange, setPendingChange] = useState<PendingMemberChange | null>(null);

  const loadState = useCallback(async () => {
    if (!trip) return;
    const [m, p, e] = await Promise.all([
      getTripMembers(trip.id),
      listPeople(),
      listTripExpenses(trip.id),
    ]);
    setMembers(m);
    setAllPeople(p);
    setExpenses(e);
  }, [trip]);

  useEffect(() => {
    if (visible && trip) {
      setPendingChange(null);
      setNewName('');
      loadState();
    }
  }, [visible, trip, loadState]);

  if (!visible || !trip) return null;

  const memberIdsSet = new Set(members.map((m) => m.id));
  const savedNonMembers = allPeople.filter((p) => !memberIdsSet.has(p.id));

  const commitUpdate = async (
    nextIds: string[],
    addStrategy: AddMemberStrategy,
    removeStrategy: RemoveMemberStrategy
  ) => {
    setBusy(true);
    try {
      await applyTripMemberUpdate({
        tripId: trip.id,
        nextMemberIds: nextIds,
        addStrategy,
        removeStrategy,
      });
      setPendingChange(null);
      await loadState();
      await onUpdated();
    } finally {
      setBusy(false);
    }
  };

  const handleRequestAdd = async (person: Person) => {
    if (busy || memberIdsSet.has(person.id)) return;
    const nextIds = [...members.map((m) => m.id), person.id];
    if (expenses.length === 0) {
      await commitUpdate(nextIds, 'future_only', 'keep_as_is');
      return;
    }
    setPendingChange({ kind: 'add', person, nextIds });
  };

  const handleQuickCreateAndAdd = async () => {
    const clean = newName.trim();
    if (!clean || busy) return;
    setBusy(true);
    try {
      const existing = allPeople.find(
        (p) => p.name.trim().toLowerCase() === clean.toLowerCase()
      );
      const person = existing ?? (await createPerson({ name: clean }));
      setNewName('');
      if (memberIdsSet.has(person.id)) {
        await loadState();
        return;
      }
      const nextIds = [...members.map((m) => m.id), person.id];
      if (expenses.length === 0) {
        await applyTripMemberUpdate({
          tripId: trip.id,
          nextMemberIds: nextIds,
          addStrategy: 'future_only',
          removeStrategy: 'keep_as_is',
        });
        await loadState();
        await onUpdated();
      } else {
        await loadState();
        setPendingChange({ kind: 'add', person, nextIds });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRequestRemove = async (person: Person) => {
    if (busy || person.isSelf) return;
    const nextIds = members.filter((m) => m.id !== person.id).map((m) => m.id);
    const appearsInBills = expenses.some(
      (e) =>
        e.paidByPersonId === person.id ||
        e.splits.some((s) => s.personId === person.id)
    );
    if (!appearsInBills) {
      await commitUpdate(nextIds, 'future_only', 'keep_as_is');
      return;
    }
    setPendingChange({ kind: 'remove', person, nextIds });
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAwareContainer>
        <Pressable
          style={[
            styles.backdrop,
            {
              backgroundColor:
                palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)',
            },
          ]}
          onPress={onClose}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 520, alignSelf: 'center' }}
          >
            <GlassSurface variant="modal" borderRadius={24} style={styles.sheet}>
              <View style={[styles.handle, { backgroundColor: palette.border }]} />

              <View style={styles.header}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.title, { color: palette.ink }]} numberOfLines={1}>
                    {trip.emoji} Trip Members ({members.length})
                  </Text>
                  <Text style={[styles.sub, { color: palette.sub }]} numberOfLines={1}>
                    {trip.title}
                  </Text>
                </View>
                <Pressable
                  onPress={onClose}
                  style={[styles.doneBtn, { backgroundColor: palette.accent }]}
                >
                  <Text style={[styles.doneText, { color: palette.accentInk }]}>Done</Text>
                </Pressable>
              </View>

              {/* 1-Line Quick Add by Name */}
              <View style={styles.quickAddRow}>
                <TextInput
                  value={newName}
                  onChangeText={setNewName}
                  placeholder="Add friend by name..."
                  placeholderTextColor={palette.muted}
                  onSubmitEditing={handleQuickCreateAndAdd}
                  returnKeyType="done"
                  style={[
                    styles.input,
                    {
                      backgroundColor: useGlass ? palette.glassStrong : palette.tile,
                      color: palette.ink,
                      borderColor: palette.border,
                    },
                  ]}
                />
                <Pressable
                  disabled={!newName.trim() || busy}
                  onPress={handleQuickCreateAndAdd}
                  style={[
                    styles.addPill,
                    {
                      backgroundColor: newName.trim() ? palette.accent : palette.tile,
                      opacity: busy ? 0.6 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.addPillText,
                      { color: newName.trim() ? palette.accentInk : palette.muted },
                    ]}
                  >
                    + Add
                  </Text>
                </Pressable>
              </View>

              {/* Explicit Bill-Update Prompt on Add / Remove */}
              {pendingChange ? (
                <View
                  style={[
                    styles.promptCard,
                    {
                      backgroundColor: useGlass ? palette.glassStrong : palette.tile,
                      borderColor: palette.accent,
                    },
                  ]}
                >
                  <View style={styles.promptHead}>
                    <Text style={[styles.promptTitle, { color: palette.ink }]}>
                      {pendingChange.kind === 'add'
                        ? `Include ${pendingChange.person.name} in existing ${expenses.length} bills?`
                        : `Re-split ${pendingChange.person.name}'s existing bills?`}
                    </Text>
                    <Pressable onPress={() => setPendingChange(null)} hitSlop={8}>
                      <Text style={{ color: palette.muted, fontSize: 13, fontWeight: '800' }}>
                        ✕
                      </Text>
                    </Pressable>
                  </View>

                  {pendingChange.kind === 'add' ? (
                    <View style={{ gap: 7 }}>
                      <Pressable
                        disabled={busy}
                        onPress={() =>
                          commitUpdate(pendingChange.nextIds, 'include_equal', 'keep_as_is')
                        }
                        style={[
                          styles.choiceBtn,
                          { backgroundColor: palette.accentSoft, borderColor: palette.accent },
                        ]}
                      >
                        <Text style={[styles.choiceTitle, { color: palette.accent }]}>
                          ✓ Split past equal bills
                        </Text>
                        <Text style={[styles.choiceSub, { color: palette.sub }]}>
                          Re-calculates existing equal splits to include {pendingChange.person.name}
                        </Text>
                      </Pressable>

                      <Pressable
                        disabled={busy}
                        onPress={() =>
                          commitUpdate(pendingChange.nextIds, 'future_only', 'keep_as_is')
                        }
                        style={[
                          styles.choiceBtn,
                          { backgroundColor: palette.card, borderColor: palette.border },
                        ]}
                      >
                        <Text style={[styles.choiceTitle, { color: palette.ink }]}>
                          Keep past bills as-is
                        </Text>
                        <Text style={[styles.choiceSub, { color: palette.sub }]}>
                          Only include {pendingChange.person.name} in new bills from now on
                        </Text>
                      </Pressable>
                    </View>
                  ) : (
                    <View style={{ gap: 7 }}>
                      <Pressable
                        disabled={busy}
                        onPress={() =>
                          commitUpdate(pendingChange.nextIds, 'future_only', 'resplit_remaining')
                        }
                        style={[
                          styles.choiceBtn,
                          { backgroundColor: palette.accentSoft, borderColor: palette.accent },
                        ]}
                      >
                        <Text style={[styles.choiceTitle, { color: palette.accent }]}>
                          ✓ Re-split among remaining members
                        </Text>
                        <Text style={[styles.choiceSub, { color: palette.sub }]}>
                          Redistributes {pendingChange.person.name}'s shares across remaining people
                        </Text>
                      </Pressable>

                      <Pressable
                        disabled={busy}
                        onPress={() =>
                          commitUpdate(pendingChange.nextIds, 'future_only', 'keep_as_is')
                        }
                        style={[
                          styles.choiceBtn,
                          { backgroundColor: palette.card, borderColor: palette.border },
                        ]}
                      >
                        <Text style={[styles.choiceTitle, { color: palette.ink }]}>
                          Keep past bills as-is
                        </Text>
                        <Text style={[styles.choiceSub, { color: palette.sub }]}>
                          Preserve past amounts and remove from future bills only
                        </Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              ) : null}

              <ScrollView style={{ maxHeight: 300 }} showsVerticalScrollIndicator={false}>
                <View style={{ gap: 8 }}>
                  <Text style={[styles.sectionLabel, { color: palette.muted }]}>
                    IN THIS TRIP ({members.length})
                  </Text>
                  {members.map((m) => (
                    <View
                      key={m.id}
                      style={[
                        styles.personRow,
                        { backgroundColor: useGlass ? palette.glassStrong : palette.tile },
                      ]}
                    >
                      <PersonAvatar name={m.name} color={m.avatarColor} size={32} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[styles.personName, { color: palette.ink }]} numberOfLines={1}>
                          {m.name}
                        </Text>
                        <Text style={[styles.personMeta, { color: palette.sub }]} numberOfLines={1}>
                          {m.isSelf
                            ? 'Owner'
                            : [m.phone, m.email, m.upiId].filter(Boolean).join(' • ') || 'Trip member'}
                        </Text>
                      </View>
                      {m.isSelf ? (
                        <View style={[styles.ownerPill, { backgroundColor: palette.accentSoft }]}>
                          <Text style={{ color: palette.accent, fontSize: 10.5, fontWeight: '800' }}>
                            You
                          </Text>
                        </View>
                      ) : (
                        <Pressable
                          disabled={busy}
                          onPress={() => handleRequestRemove(m)}
                          style={[styles.removePill, { backgroundColor: palette.dangerSoft }]}
                        >
                          <Text style={{ color: palette.danger, fontSize: 11, fontWeight: '800' }}>
                            Remove
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  ))}

                  {savedNonMembers.length > 0 ? (
                    <>
                      <Text style={[styles.sectionLabel, { color: palette.muted, marginTop: 6 }]}>
                        ADD FROM SAVED CONTACTS ({savedNonMembers.length})
                      </Text>
                      {savedNonMembers.map((p) => (
                        <View
                          key={p.id}
                          style={[
                            styles.personRow,
                            { backgroundColor: useGlass ? palette.glassStrong : palette.tile },
                          ]}
                        >
                          <PersonAvatar name={p.name} color={p.avatarColor} size={32} />
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={[styles.personName, { color: palette.ink }]} numberOfLines={1}>
                              {p.name}
                            </Text>
                            <Text style={[styles.personMeta, { color: palette.sub }]} numberOfLines={1}>
                              {[p.phone, p.email, p.upiId].filter(Boolean).join(' • ') ||
                                'Tap + Add to include'}
                            </Text>
                          </View>
                          <Pressable
                            disabled={busy}
                            onPress={() => handleRequestAdd(p)}
                            style={[styles.removePill, { backgroundColor: palette.accentSoft }]}
                          >
                            <Text style={{ color: palette.accent, fontSize: 11, fontWeight: '800' }}>
                              + Add
                            </Text>
                          </Pressable>
                        </View>
                      ))}
                    </>
                  ) : null}
                </View>
              </ScrollView>
            </GlassSurface>
          </Pressable>
        </Pressable>
      </KeyboardAwareContainer>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 12,
  },
  sheet: {
    width: '100%',
    maxHeight: '88%',
    borderRadius: RADII.card + 4,
    padding: 16,
    paddingBottom: 22,
    gap: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: { fontSize: 16, fontWeight: '800' },
  sub: { fontSize: 11.5, marginTop: 1 },
  doneBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: RADII.pill },
  doneText: { fontSize: 12, fontWeight: '800' },
  quickAddRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    fontWeight: '600',
  },
  addPill: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  addPillText: { fontSize: 12.5, fontWeight: '800' },
  promptCard: {
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 12,
    gap: 8,
  },
  promptHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  promptTitle: { fontSize: 13, fontWeight: '800', flex: 1 },
  choiceBtn: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 2,
  },
  choiceTitle: { fontSize: 12.5, fontWeight: '800' },
  choiceSub: { fontSize: 11 },
  sectionLabel: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.7 },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 14,
  },
  personName: { fontSize: 13.5, fontWeight: '800' },
  personMeta: { fontSize: 11, marginTop: 1 },
  ownerPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: RADII.pill },
  removePill: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: RADII.pill },
});
