import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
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

import { ConfirmDialog, type ConfirmDialogState } from '@/components/ConfirmDialog';
import { PersonAvatar } from '@/components/PersonAvatar';
import {
  createPerson,
  deletePerson,
  deleteReminderRecord,
  listPeople,
  listReminders,
  updatePerson,
  type Person,
  type ReminderRecord,
} from '@/db/repository';
import { CURRENCIES, getCurrencyInfo } from '@/domain/currency';
import { exportBackupFile, importBackupFile } from '@/services/backup';
import { cancelLocalReminder } from '@/services/notifications';
import { useAppTheme } from '@/theme/ThemeProvider';
import { useResponsive } from '@/theme/responsive';
import { RADII, type ThemeMode } from '@/theme/tokens';

export default function SettingsScreen() {
  const {
    palette,
    themeMode,
    setThemeMode,
    defaultCurrency,
    setDefaultCurrency,
    reloadSettings,
  } = useAppTheme();
  const { formMaxWidth, horizontalPadding } = useResponsive();
  const router = useRouter();

  const [people, setPeople] = useState<Person[]>([]);
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [currencyModalOpen, setCurrencyModalOpen] = useState(false);

  const [personModalOpen, setPersonModalOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<Person | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [upiId, setUpiId] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const loadData = useCallback(async () => {
    const [pRows, rRows] = await Promise.all([listPeople(), listReminders()]);
    setPeople(pRows);
    setReminders(rRows);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const openAddPerson = () => {
    setEditingPerson(null);
    setName('');
    setPhone('');
    setEmail('');
    setUpiId('');
    setPersonModalOpen(true);
  };

  const openEditPerson = (person: Person) => {
    setEditingPerson(person);
    setName(person.name);
    setPhone(person.phone ?? '');
    setEmail(person.email ?? '');
    setUpiId(person.upiId ?? '');
    setPersonModalOpen(true);
  };

  const handleSavePerson = async () => {
    if (!editingPerson?.isSelf && !name.trim()) {
      setConfirmDialog({
        title: 'Name required',
        message: 'Enter a contact name.',
        hideCancel: true,
      });
      return;
    }
    if (editingPerson) {
      await updatePerson(editingPerson.id, {
        name: editingPerson.isSelf ? name.trim() || 'You' : name,
        phone,
        email,
        upiId,
      });
    } else {
      await createPerson({ name, phone, email, upiId });
    }
    setPersonModalOpen(false);
    await loadData();
  };

  const handleDeletePerson = (person: Person) => {
    if (person.isSelf) return;
    setConfirmDialog({
      title: 'Remove Contact?',
      message: `Delete ${person.name} from Saved People?`,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        try {
          await deletePerson(person.id);
          await loadData();
        } catch {
          setConfirmDialog({
            title: 'In Use',
            message:
              'This person is referenced in existing trip expenses and cannot be deleted.',
            hideCancel: true,
          });
        }
      },
    });
  };

  const handleCancelReminder = async (rem: ReminderRecord) => {
    await cancelLocalReminder(rem.notificationId);
    await deleteReminderRecord(rem.id);
    await loadData();
  };

  const handleExportBackup = async () => {
    if (backupBusy) return;
    setBackupBusy(true);
    try {
      const res = await exportBackupFile();
      setConfirmDialog({
        title: 'Backup Ready',
        message: `Exported ${res.filename} (${res.summary}).`,
        hideCancel: true,
      });
    } catch (err) {
      setConfirmDialog({
        title: 'Export Failed',
        message: err instanceof Error ? err.message : 'Could not export backup.',
        hideCancel: true,
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportBackup = () => {
    if (backupBusy) return;
    setConfirmDialog({
      title: 'Restore Backup?',
      message:
        'Importing a Travelmate backup will replace your current trips, bills, people, and memories with the backup file.',
      confirmLabel: 'Choose File',
      onConfirm: async () => {
        setBackupBusy(true);
        try {
          const res = await importBackupFile();
          if (res.cancelled) return;
          await reloadSettings();
          await loadData();
          setConfirmDialog({
            title: 'Backup Restored',
            message: res.summary ?? 'All Travelmate data restored cleanly.',
            hideCancel: true,
          });
        } catch (err) {
          setConfirmDialog({
            title: 'Restore Failed',
            message: err instanceof Error ? err.message : 'Unable to import backup file.',
            hideCancel: true,
          });
        } finally {
          setBackupBusy(false);
        }
      },
    });
  };

  const owner = people.find((p) => p.isSelf);
  const contacts = people.filter((p) => !p.isSelf);

  const currencyInfo = getCurrencyInfo(defaultCurrency);
  const boundStyle = {
    width: '100%' as const,
    maxWidth: formMaxWidth,
    alignSelf: 'center' as const,
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]} edges={['top']}>
      <View style={[styles.header, boundStyle, { paddingHorizontal: horizontalPadding }]}>
        <Text style={[styles.title, { color: palette.ink }]}>Settings & People</Text>
        <Text style={[styles.subtitle, { color: palette.sub }]}>
          Theme mode, currency & global saved friends
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          boundStyle,
          { paddingHorizontal: horizontalPadding },
        ]}
      >
        {/* Owner Profile Card */}
        {owner ? (
          <Pressable
            onPress={() => openEditPerson(owner)}
            style={[
              styles.rowCard,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <PersonAvatar name={owner.name} color={owner.avatarColor} size={38} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: palette.ink }]}>
                  Your Profile: {owner.name}
                </Text>
                <Text style={[styles.rowSub, { color: palette.sub }]} numberOfLines={1}>
                  {owner.upiId
                    ? `UPI: ${owner.upiId}`
                    : 'Used in expense splits & WhatsApp slips'}
                </Text>
              </View>
            </View>
            <View style={[styles.pill, { backgroundColor: palette.tile }]}>
              <Text style={[styles.pillText, { color: palette.ink }]}>Rename</Text>
            </View>
          </Pressable>
        ) : null}

        {/* Theme Mode Switcher */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.sectionLabel, { color: palette.muted }]}>THEME STYLE</Text>
          <View style={styles.themeGrid}>
            {(
              [
                { id: 'light', icon: '☀️', label: 'White', bg: '#FFFFFF', ink: '#141413' },
                { id: 'dark', icon: '🌙', label: 'Dark', bg: '#141418', ink: '#FAFAFA' },
                { id: 'system', icon: '📱', label: 'System', bg: palette.tile, ink: palette.ink },
              ] as { id: ThemeMode; icon: string; label: string; bg: string; ink: string }[]
            ).map((opt) => {
              const active = themeMode === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setThemeMode(opt.id)}
                  style={[
                    styles.themeCard,
                    {
                      backgroundColor: opt.bg,
                      borderColor: active ? palette.accent : palette.border,
                      borderWidth: active ? 2 : 1,
                    },
                  ]}
                >
                  <Text style={styles.themeIcon}>{opt.icon}</Text>
                  <Text style={[styles.themeLabel, { color: opt.ink }]}>{opt.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Default Currency */}
        <Pressable
          onPress={() => setCurrencyModalOpen(true)}
          style={[
            styles.rowCard,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <View style={styles.rowTextWrap}>
            <Text style={[styles.rowTitle, { color: palette.ink }]}>
              Default Currency
            </Text>
            <Text style={[styles.rowSub, { color: palette.sub }]}>
              Used as default when creating new trips
            </Text>
          </View>
          <View style={[styles.pill, { backgroundColor: palette.tile }]}>
            <Text style={[styles.pillText, { color: palette.ink }]}>
              {currencyInfo.code} {currencyInfo.symbol} ▾
            </Text>
          </View>
        </Pressable>

        {/* Global Saved People Directory */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <View style={styles.dirHeader}>
            <View style={styles.rowTextWrap}>
              <Text style={[styles.rowTitle, { color: palette.ink }]}>
                Saved People ({contacts.length})
              </Text>
              <Text style={[styles.rowSub, { color: palette.sub }]}>
                Reused across trips with WhatsApp & Email
              </Text>
            </View>
            <Pressable
              onPress={openAddPerson}
              style={[styles.addBtn, { backgroundColor: palette.accentSoft }]}
            >
              <Text style={[styles.addBtnText, { color: palette.accent }]}>+ Add</Text>
            </Pressable>
          </View>

          <View style={styles.peopleList}>
            {contacts.length === 0 ? (
              <Text style={[styles.rowSub, { color: palette.muted }]}>
                No saved friends yet. Tap + Add to store WhatsApp & Email details.
              </Text>
            ) : (
              contacts.map((person) => {
                const sub =
                  [person.phone, person.email, person.upiId]
                    .filter(Boolean)
                    .join(' • ') || 'Tap to add phone, email or UPI ID';
                return (
                  <Pressable
                    key={person.id}
                    onPress={() => openEditPerson(person)}
                    style={[styles.personRow, { backgroundColor: palette.tile }]}
                  >
                    <PersonAvatar name={person.name} color={person.avatarColor} size={34} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.personName, { color: palette.ink }]}>
                        {person.name}
                      </Text>
                      <Text style={[styles.personSub, { color: palette.sub }]} numberOfLines={1}>
                        {sub}
                      </Text>
                    </View>
                    <Pressable onPress={() => handleDeletePerson(person)}>
                      <Text style={[styles.deleteText, { color: palette.danger }]}>
                        Remove
                      </Text>
                    </Pressable>
                  </Pressable>
                );
              })
            )}
          </View>
        </View>

        {/* Scheduled Reminders Hub */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.sectionLabel, { color: palette.muted }]}>
            SCHEDULED REMINDERS ({reminders.length})
          </Text>
          {reminders.length === 0 ? (
            <Text style={[styles.rowSub, { color: palette.muted }]}>
              No active reminders. Schedule one from any Scrapbook snap or Trip settlement.
            </Text>
          ) : (
            <View style={styles.peopleList}>
              {reminders.map((rem) => (
                <Pressable
                  key={rem.id}
                  onPress={() => {
                    if (rem.targetType === 'scrapbook' && rem.targetId !== 'home') {
                      router.push({
                        pathname: '/scrapbook/[id]',
                        params: { id: rem.targetId },
                      });
                    } else if (rem.targetType === 'settlement' && rem.targetId !== 'home') {
                      router.push({
                        pathname: '/trip/[id]/settle',
                        params: { id: rem.targetId },
                      });
                    }
                  }}
                  style={[styles.personRow, { backgroundColor: palette.tile }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.personName, { color: palette.ink }]} numberOfLines={1}>
                      {rem.title}
                    </Text>
                    <Text style={[styles.personSub, { color: palette.sub }]} numberOfLines={1}>
                      {new Date(rem.triggerAt).toLocaleString()} • {rem.repeatRule}
                    </Text>
                  </View>
                  <Pressable onPress={() => handleCancelReminder(rem)}>
                    <Text style={[styles.deleteText, { color: palette.danger }]}>
                      Cancel
                    </Text>
                  </Pressable>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {/* Device Backup Export & Restore */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.sectionLabel, { color: palette.muted }]}>
            DEVICE BACKUP (.JSON)
          </Text>
          <View style={styles.peopleList}>
            <Pressable
              disabled={backupBusy}
              onPress={handleExportBackup}
              style={[styles.personRow, { backgroundColor: palette.tile }]}
            >
              <View style={styles.rowTextWrap}>
                <Text style={[styles.personName, { color: palette.ink }]}>
                  📦 Export Full Backup
                </Text>
                <Text style={[styles.personSub, { color: palette.sub }]} numberOfLines={2}>
                  Save trips, bills, people & photos to one portable file
                </Text>
              </View>
              <View style={[styles.pill, { backgroundColor: palette.accentSoft }]}>
                <Text style={[styles.pillText, { color: palette.accent }]}>
                  {backupBusy ? '...' : 'Export'}
                </Text>
              </View>
            </Pressable>

            <Pressable
              disabled={backupBusy}
              onPress={handleImportBackup}
              style={[styles.personRow, { backgroundColor: palette.tile }]}
            >
              <View style={styles.rowTextWrap}>
                <Text style={[styles.personName, { color: palette.ink }]}>
                  📥 Restore from Backup File
                </Text>
                <Text style={[styles.personSub, { color: palette.sub }]} numberOfLines={2}>
                  Import a saved Travelmate JSON backup onto this device
                </Text>
              </View>
              <View style={[styles.pill, { backgroundColor: palette.card }]}>
                <Text style={[styles.pillText, { color: palette.ink }]}>Import</Text>
              </View>
            </Pressable>
          </View>
        </View>
      </ScrollView>

      {/* Currency Picker Modal */}
      <Modal
        visible={currencyModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCurrencyModalOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setCurrencyModalOpen(false)}
        >
          <Pressable
            style={[
              styles.modalCard,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={[styles.modalTitle, { color: palette.ink }]}>
              Default Currency
            </Text>
            <ScrollView style={{ maxHeight: 320 }}>
              {CURRENCIES.map((c) => (
                <Pressable
                  key={c.code}
                  onPress={async () => {
                    await setDefaultCurrency(c.code);
                    setCurrencyModalOpen(false);
                  }}
                  style={[
                    styles.currencyOpt,
                    {
                      backgroundColor:
                        defaultCurrency === c.code ? palette.accentSoft : palette.tile,
                    },
                  ]}
                >
                  <Text style={[styles.currencyOptText, { color: palette.ink }]}>
                    {c.code} ({c.symbol}) — {c.name}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Add / Edit Person Modal */}
      <Modal
        visible={personModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPersonModalOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setPersonModalOpen(false)}
        >
          <Pressable
            style={[
              styles.modalCard,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={[styles.modalTitle, { color: palette.ink }]}>
              {editingPerson?.isSelf
                ? 'Edit Your Profile'
                : editingPerson
                ? 'Edit Contact'
                : 'Add Saved Person'}
            </Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={editingPerson?.isSelf ? 'Name (defaults to "You")' : 'Name (required)'}
              placeholderTextColor={palette.muted}
              style={[
                styles.input,
                { backgroundColor: palette.tile, color: palette.ink, borderColor: palette.border },
              ]}
            />
            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder="WhatsApp phone (optional)"
              keyboardType="phone-pad"
              placeholderTextColor={palette.muted}
              style={[
                styles.input,
                { backgroundColor: palette.tile, color: palette.ink, borderColor: palette.border },
              ]}
            />
            <TextInput
              value={email}
              onChangeText={setEmail}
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
              value={upiId}
              onChangeText={setUpiId}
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
                onPress={() => setPersonModalOpen(false)}
                style={[styles.modalBtn, { backgroundColor: palette.tile }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.ink }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleSavePerson}
                style={[styles.modalBtn, { backgroundColor: palette.accent }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.accentInk }]}>
                  Save
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 10 },
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  subtitle: { fontSize: 12, marginTop: 2 },
  scroll: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  card: { borderRadius: RADII.card, borderWidth: 1, padding: 16, gap: 12 },
  sectionLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  themeGrid: { flexDirection: 'row', gap: 8 },
  themeCard: {
    flex: 1,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 4,
  },
  themeIcon: { fontSize: 18 },
  themeLabel: { fontSize: 12, fontWeight: '800' },
  rowCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  rowTextWrap: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 14, fontWeight: '800' },
  rowSub: { fontSize: 11, marginTop: 2 },
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: RADII.pill, flexShrink: 0 },
  pillText: { fontSize: 12, fontWeight: '800' },
  dirHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  addBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: RADII.pill, flexShrink: 0 },
  addBtnText: { fontSize: 12, fontWeight: '800' },
  peopleList: { gap: 8 },
  personRow: {
    padding: 10,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  personName: { fontSize: 13, fontWeight: '800' },
  personSub: { fontSize: 11, marginTop: 1 },
  deleteText: { fontSize: 11, fontWeight: '800' },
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
  currencyOpt: { padding: 12, borderRadius: 12, marginBottom: 6 },
  currencyOptText: { fontSize: 13, fontWeight: '700' },
  input: {
    borderRadius: RADII.tile,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
  },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  modalBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: RADII.tile,
    alignItems: 'center',
  },
  modalBtnText: { fontSize: 13, fontWeight: '800' },
});
