import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppLoadingOverlay } from '@/components/AppLoader';
import { ConfirmDialog, type ConfirmDialogState } from '@/components/ConfirmDialog';
import { GlassSurface } from '@/components/GlassSurface';
import { KeyboardAwareContainer } from '@/components/KeyboardAwareContainer';
import { LiquidBackdrop } from '@/components/LiquidBackdrop';
import { PersonAvatar } from '@/components/PersonAvatar';
import { StorageOptimizerModal } from '@/components/StorageOptimizerModal';
import {
  createPerson,
  deletePerson,
  deleteReminderRecord,
  getAppSettings,
  listPeople,
  listReminders,
  updateAppSettings,
  updatePerson,
  type Person,
  type ReminderRecord,
} from '@/db/repository';
import { CURRENCIES, getCurrencyInfo } from '@/domain/currency';
import {
  exportBackupFile,
  importBackupFile,
  listSavedLocalBackups,
  restoreBackupFromUri,
  type SavedLocalBackup,
} from '@/services/backup';
import { getTravelmateStorageStats } from '@/services/media';
import { cancelLocalReminder } from '@/services/notifications';
import { useAppTheme } from '@/theme/ThemeProvider';
import { useResponsive } from '@/theme/responsive';
import { RADII, type ThemeMode } from '@/theme/tokens';

export default function SettingsScreen() {
  const {
    palette,
    themeMode,
    setThemeMode,
    uiTheme,
    themeSpec,
    availableThemes,
    setUiTheme,
    defaultCurrency,
    setDefaultCurrency,
    reloadSettings,
  } = useAppTheme();
  const { formMaxWidth, horizontalPadding } = useResponsive();
  const isLiquid = Boolean(themeSpec.surface.liquidGlass);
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
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [restoreModalOpen, setRestoreModalOpen] = useState(false);
  const [savedBackups, setSavedBackups] = useState<SavedLocalBackup[]>([]);
  const [autoSaveGallery, setAutoSaveGallery] = useState(false);
  const [appLockEnabled, setAppLockEnabled] = useState(false);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  const [storageModalOpen, setStorageModalOpen] = useState(false);
  const [storageStats, setStorageStats] = useState<{ fileCount: number; totalBytes: number }>({
    fileCount: 0,
    totalBytes: 0,
  });
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const loadData = useCallback(async () => {
    const [pRows, rRows, appSet, stats] = await Promise.all([
      listPeople(),
      listReminders(),
      getAppSettings(),
      getTravelmateStorageStats(),
    ]);
    setPeople(pRows);
    setReminders(rRows);
    setAutoSaveGallery(appSet.autoSaveGallery);
    setAppLockEnabled(appSet.appLockEnabled);
    setLastBackupAt(appSet.lastBackupAt);
    setStorageStats(stats);
    setSavedBackups(listSavedLocalBackups());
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

  const runExportBackup = async (mode: 'folder' | 'share') => {
    if (backupBusy) return;
    setExportModalOpen(false);
    setBackupBusy(true);
    try {
      const res = await exportBackupFile({ mode });
      setSavedBackups(listSavedLocalBackups());
      const nowIso = new Date().toISOString();
      await updateAppSettings({ lastBackupAt: nowIso });
      setLastBackupAt(nowIso);
      if (res.cancelled) {
        setConfirmDialog({
          title: 'Saved In-App',
          message: `Folder selection was cancelled. A copy (${res.filename}) is still saved inside Travelmate for one-tap restore.`,
          hideCancel: true,
        });
        return;
      }
      setConfirmDialog({
        title: 'Backup Ready',
        message: `Exported ${res.filename} (${res.summary}).${
          res.locationLabel ? `\nLocation: ${res.locationLabel}` : ''
        }`,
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

  const handleExportBackup = () => {
    if (backupBusy) return;
    if (Platform.OS === 'android') {
      setExportModalOpen(true);
      return;
    }
    void runExportBackup('share');
  };

  const runRestoreFromUri = async (backup: SavedLocalBackup) => {
    setRestoreModalOpen(false);
    setConfirmDialog({
      title: 'Restore Backup?',
      message: `Replace your current trips, bills, people, and memories with ${backup.name}?`,
      confirmLabel: 'Restore',
      onConfirm: async () => {
        setBackupBusy(true);
        try {
          const res = await restoreBackupFromUri(backup.uri);
          await reloadSettings();
          await loadData();
          setConfirmDialog({
            title: 'Backup Restored',
            message: res.summary,
            hideCancel: true,
          });
        } catch (err) {
          setConfirmDialog({
            title: 'Restore Failed',
            message: err instanceof Error ? err.message : 'Unable to restore backup file.',
            hideCancel: true,
          });
        } finally {
          setBackupBusy(false);
        }
      },
    });
  };

  const runBrowseImportBackup = () => {
    setRestoreModalOpen(false);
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

  const handleImportBackup = () => {
    if (backupBusy) return;
    if (Platform.OS === 'web') {
      runBrowseImportBackup();
      return;
    }
    setSavedBackups(listSavedLocalBackups());
    setRestoreModalOpen(true);
  };

  const owner = people.find((p) => p.isSelf);
  const contacts = people.filter((p) => !p.isSelf);

  const currencyInfo = getCurrencyInfo(defaultCurrency);
  const boundStyle = {
    width: '100%' as const,
    maxWidth: formMaxWidth,
    alignSelf: 'center' as const,
  };

  const modalBackdropBg =
    palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)';
  const modalTileBg = palette.mode === 'light' ? '#F1F5F9' : '#1E293B';
  const modalInputBorder =
    palette.mode === 'light' ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.14)';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]} edges={['top']}>
      <LiquidBackdrop />
      <View style={[styles.header, boundStyle, { paddingHorizontal: horizontalPadding }]}>
        <Text style={[styles.title, { color: palette.ink }]}>Settings</Text>
        <Text style={[styles.subtitle, { color: palette.sub }]}>
          Appearance, currency, contacts &amp; backups
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          boundStyle,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: themeSpec.chrome.dockMode === 'floating-overlay' ? 124 : 24,
          },
        ]}
      >
        {/* Owner Profile Card */}
        {owner ? (
          <Pressable onPress={() => openEditPerson(owner)}>
            <GlassSurface variant="card" borderRadius={18} style={styles.rowCard}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                <PersonAvatar name={owner.name} color={owner.avatarColor} size={38} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowTitle, { color: palette.ink }]}>
                    Your Profile: {owner.name}
                  </Text>
                  <Text style={[styles.rowSub, { color: palette.sub }]} numberOfLines={1}>
                    {owner.upiId
                      ? `UPI: ${owner.upiId}`
                      : 'Shown in expense splits & payment summaries'}
                  </Text>
                </View>
              </View>
              <View style={[styles.pill, { backgroundColor: palette.tile }]}>
                <Text style={[styles.pillText, { color: palette.ink }]}>Rename</Text>
              </View>
            </GlassSurface>
          </Pressable>
        ) : null}

        {/* Theme Mode Switcher */}
        <GlassSurface
          variant="card"
          borderRadius={isLiquid ? 20 : 18}
          style={styles.card}
        >
          <Text style={[styles.sectionLabel, { color: palette.muted }]}>APPEARANCE</Text>
          {isLiquid ? (
            <View
              style={[
                styles.segmentedTrack,
                {
                  backgroundColor: palette.tile,
                  borderColor: palette.glassBorder,
                },
              ]}
            >
              {(
                [
                  { id: 'light', label: 'Light' },
                  { id: 'dark', label: 'Dark' },
                  { id: 'system', label: 'Auto' },
                ] as { id: ThemeMode; label: string }[]
              ).map((opt) => {
                const active = themeMode === opt.id;
                const modalBackdropBg =
    palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)';
  const modalTileBg = palette.mode === 'light' ? '#F1F5F9' : '#1E293B';
  const modalInputBorder =
    palette.mode === 'light' ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.14)';

  return (
                  <Pressable
                    key={opt.id}
                    onPress={() => setThemeMode(opt.id)}
                    style={[
                      styles.segmentedItem,
                      active && {
                        backgroundColor: palette.accentSoft,
                        borderColor: palette.glassHighlight,
                        borderWidth: 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentedText,
                        { color: active ? palette.ink : palette.sub },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <View style={styles.themeGrid}>
              {(
                [
                  { id: 'light', icon: '☀️', label: 'Light', bg: '#FFFFFF', ink: '#141413' },
                  { id: 'dark', icon: '🌙', label: 'Dark', bg: '#141418', ink: '#FAFAFA' },
                  { id: 'system', icon: '🌓', label: 'Auto', bg: palette.tile, ink: palette.ink },
                ] as { id: ThemeMode; icon: string; label: string; bg: string; ink: string }[]
              ).map((opt) => {
                const active = themeMode === opt.id;
                const modalBackdropBg =
    palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)';
  const modalTileBg = palette.mode === 'light' ? '#F1F5F9' : '#1E293B';
  const modalInputBorder =
    palette.mode === 'light' ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.14)';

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
          )}

          <Text style={[styles.sectionLabel, { color: palette.muted, marginTop: 4 }]}>
            INTERFACE STYLE
          </Text>
          <View style={{ gap: 8 }}>
            {availableThemes.map((t) => {
              const active = uiTheme === t.id;
              const modalBackdropBg =
    palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)';
  const modalTileBg = palette.mode === 'light' ? '#F1F5F9' : '#1E293B';
  const modalInputBorder =
    palette.mode === 'light' ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.14)';

  return (
                <Pressable
                  key={t.id}
                  onPress={() => setUiTheme(t.id)}
                  style={[
                    styles.personRow,
                    {
                      backgroundColor: active ? palette.accentSoft : palette.tile,
                      borderColor: active ? palette.accent : palette.border,
                      borderWidth: active ? 1.5 : 1,
                    },
                  ]}
                >
                  <View style={{ flexDirection: 'row', gap: 4 }}>
                    {t.swatches.map((hex, i) => (
                      <View
                        key={i}
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: 6,
                          backgroundColor: hex,
                          borderWidth: 1,
                          borderColor: palette.border,
                        }}
                      />
                    ))}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.personName, { color: palette.ink }]}>{t.label}</Text>
                    <Text style={[styles.personSub, { color: palette.sub }]} numberOfLines={1}>
                      {t.description}
                    </Text>
                  </View>
                  {active ? (
                    <Text style={{ color: palette.accent, fontSize: 12, fontWeight: '800' }}>
                      Active
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </GlassSurface>

        {/* Default Currency */}
        <Pressable onPress={() => setCurrencyModalOpen(true)}>
          <GlassSurface variant="card" borderRadius={18} style={styles.rowCard}>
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
          </GlassSurface>
        </Pressable>

        {/* Global Saved People Directory */}
        <GlassSurface variant="card" borderRadius={18} style={styles.card}>
          <View style={styles.dirHeader}>
            <View style={styles.rowTextWrap}>
              <Text style={[styles.rowTitle, { color: palette.ink }]}>
                Saved People ({contacts.length})
              </Text>
              <Text style={[styles.rowSub, { color: palette.sub }]}>
                Quickly add travel companions across trips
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
                No saved contacts yet. Tap + Add to save friends for trip splits.
              </Text>
            ) : (
              contacts.map((person) => {
                const sub =
                  [person.phone, person.email, person.upiId]
                    .filter(Boolean)
                    .join(' • ') || 'Tap to add phone, email or UPI ID';
                const modalBackdropBg =
    palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)';
  const modalTileBg = palette.mode === 'light' ? '#F1F5F9' : '#1E293B';
  const modalInputBorder =
    palette.mode === 'light' ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.14)';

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
        </GlassSurface>

        {/* Scheduled Reminders Hub */}
        <GlassSurface variant="card" borderRadius={18} style={styles.card}>
          <Text style={[styles.sectionLabel, { color: palette.muted }]}>
            SCHEDULED REMINDERS ({reminders.length})
          </Text>
            {reminders.length === 0 ? (
            <Text style={[styles.rowSub, { color: palette.muted }]}>
              No active reminders. Schedule one from any Memory or Trip settlement.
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
        </GlassSurface>

        {/* Media Storage & Gallery Auto-Save */}
        <GlassSurface variant="card" borderRadius={18} style={styles.card}>
          <Text style={[styles.sectionLabel, { color: palette.muted }]}>
            MEDIA STORAGE &amp; GALLERY
          </Text>
          <View style={styles.peopleList}>
            <View style={[styles.personRow, { backgroundColor: palette.tile }]}>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.personName, { color: palette.ink }]}>
                  🖼️ Auto-Save Photos to Gallery
                </Text>
                <Text style={[styles.personSub, { color: palette.sub }]} numberOfLines={2}>
                  Off by default. Saves a copy of new photos to your gallery.
                </Text>
              </View>
              <Switch
                value={autoSaveGallery}
                onValueChange={async (val) => {
                  setAutoSaveGallery(val);
                  await updateAppSettings({ autoSaveGallery: val });
                }}
                trackColor={{ false: palette.border, true: palette.accent }}
                thumbColor="#FFFFFF"
              />
            </View>
            <Pressable
              onPress={() => router.push('/passport' as any)}
              style={[styles.personRow, { backgroundColor: palette.tile }]}
            >
              <View style={styles.rowTextWrap}>
                <Text style={[styles.personName, { color: palette.ink }]}>
                  🛂 Travelmate Passport
                </Text>
                <Text style={[styles.personSub, { color: palette.sub }]}>
                  Collectible vintage ink stamps for every trip &amp; place
                </Text>
              </View>
              <View style={[styles.pill, { backgroundColor: palette.accentSoft }]}>
                <Text style={[styles.pillText, { color: palette.accent }]}>Open ›</Text>
              </View>
            </Pressable>
            <Pressable
              onPress={() => router.push('/badges' as any)}
              style={[styles.personRow, { backgroundColor: palette.tile }]}
            >
              <View style={styles.rowTextWrap}>
                <Text style={[styles.personName, { color: palette.ink }]}>
                  🏆 Trophy Shelf
                </Text>
                <Text style={[styles.personSub, { color: palette.sub }]}>
                  Explorer badges &amp; streaks earned from real journeys
                </Text>
              </View>
              <View style={[styles.pill, { backgroundColor: palette.accentSoft }]}>
                <Text style={[styles.pillText, { color: palette.accent }]}>View ›</Text>
              </View>
            </Pressable>
            <Pressable
              onPress={() => router.push('/wall' as any)}
              style={[styles.personRow, { backgroundColor: palette.tile }]}
            >
              <View style={styles.rowTextWrap}>
                <Text style={[styles.personName, { color: palette.ink }]}>
                  📌 Pinned Polaroid Wall
                </Text>
                <Text style={[styles.personSub, { color: palette.sub }]}>
                  Corkboard &amp; fridge collage of your favorite snaps
                </Text>
              </View>
              <View style={[styles.pill, { backgroundColor: palette.card }]}>
                <Text style={[styles.pillText, { color: palette.ink }]}>Open ›</Text>
              </View>
            </Pressable>
            <Pressable
              onPress={() => router.push('/capsules' as any)}
              style={[styles.personRow, { backgroundColor: palette.tile }]}
            >
              <View style={styles.rowTextWrap}>
                <Text style={[styles.personName, { color: palette.ink }]}>
                  ⏳ Time Capsules
                </Text>
                <Text style={[styles.personSub, { color: palette.sub }]}>
                  Seal memories behind a wax stamp until a future date
                </Text>
              </View>
              <View style={[styles.pill, { backgroundColor: palette.card }]}>
                <Text style={[styles.pillText, { color: palette.ink }]}>Open ›</Text>
              </View>
            </Pressable>
            <Pressable
              onPress={() => router.push('/reel' as any)}
              style={[styles.personRow, { backgroundColor: palette.tile }]}
            >
              <View style={styles.rowTextWrap}>
                <Text style={[styles.personName, { color: palette.ink }]}>
                  🎬 Voice Story Reel
                </Text>
                <Text style={[styles.personSub, { color: palette.sub }]}>
                  Auto-playing Ken-Burns slideshow with voice notes
                </Text>
              </View>
              <View style={[styles.pill, { backgroundColor: palette.accentSoft }]}>
                <Text style={[styles.pillText, { color: palette.accent }]}>Play ›</Text>
              </View>
            </Pressable>
            <Pressable
              onPress={() => router.push('/stats' as any)}
              style={[styles.personRow, { backgroundColor: palette.tile }]}
            >
              <View style={styles.rowTextWrap}>
                <Text style={[styles.personName, { color: palette.ink }]}>
                  📊 Your Travel Stats
                </Text>
                <Text style={[styles.personSub, { color: palette.sub }]}>
                  Trips, memories, distance traveled &amp; top vibe
                </Text>
              </View>
              <View style={[styles.pill, { backgroundColor: palette.accentSoft }]}>
                <Text style={[styles.pillText, { color: palette.accent }]}>View ›</Text>
              </View>
            </Pressable>
            <Pressable
              onPress={() => router.push('/hidden' as any)}
              style={[styles.personRow, { backgroundColor: palette.tile }]}
            >
              <View style={styles.rowTextWrap}>
                <Text style={[styles.personName, { color: palette.ink }]}>
                  🔐 Hidden Memories
                </Text>
                <Text style={[styles.personSub, { color: palette.sub }]}>
                  Private folder protected by biometrics or device PIN
                </Text>
              </View>
              <View style={[styles.pill, { backgroundColor: palette.card }]}>
                <Text style={[styles.pillText, { color: palette.ink }]}>Open ›</Text>
              </View>
            </Pressable>
            <View style={[styles.personRow, { backgroundColor: palette.tile }]}>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.personName, { color: palette.ink }]}>
                  🔒 App Lock (Fingerprint / PIN)
                </Text>
                <Text style={[styles.personSub, { color: palette.sub }]} numberOfLines={2}>
                  Require biometrics or device PIN when opening Travelmate
                </Text>
              </View>
              <Switch
                value={appLockEnabled}
                onValueChange={async (val) => {
                  setAppLockEnabled(val);
                  await updateAppSettings({ appLockEnabled: val });
                }}
                trackColor={{ false: palette.border, true: palette.accent }}
                thumbColor="#FFFFFF"
              />
            </View>
            <Pressable
              onPress={() => setStorageModalOpen(true)}
              style={[styles.personRow, { backgroundColor: palette.tile }]}
            >
              <View style={styles.rowTextWrap}>
                <Text style={[styles.personName, { color: palette.ink }]}>
                  💾 Internal Media Storage
                </Text>
                <Text style={[styles.personSub, { color: palette.sub }]}>
                  {(storageStats.totalBytes / (1024 * 1024)).toFixed(1)} MB ({storageStats.fileCount} files) • Tap to optimize
                </Text>
              </View>
              <View style={[styles.pill, { backgroundColor: palette.accentSoft }]}>
                <Text style={[styles.pillText, { color: palette.accent }]}>Optimize ›</Text>
              </View>
            </Pressable>
          </View>
        </GlassSurface>

        {/* Device Backup Export & Restore */}
        <GlassSurface variant="card" borderRadius={18} style={styles.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Text style={[styles.sectionLabel, { color: palette.muted }]}>
              BACKUP &amp; RESTORE
            </Text>
            {(() => {
              let label = 'Never backed up';
              let color = palette.warm;
              if (lastBackupAt) {
                const days = Math.max(
                  0,
                  Math.floor((Date.now() - new Date(lastBackupAt).getTime()) / (1000 * 60 * 60 * 24))
                );
                label = days === 0 ? 'Backed up today' : days === 1 ? '1 day ago' : `${days} days ago`;
                color = days <= 14 ? palette.accent : palette.warm;
              }
              return (
                <Text style={{ fontSize: 11, fontWeight: '700', color }}>
                  ● {label}
                </Text>
              );
            })()}
          </View>
          <View style={styles.peopleList}>
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/reminder',
                  params: { targetType: 'settlement', targetId: 'home' },
                })
              }
              style={[styles.personRow, { backgroundColor: palette.tile }]}
            >
              <View style={styles.rowTextWrap}>
                <Text style={[styles.personName, { color: palette.ink }]}>
                  ⏰ Backup Reminder
                </Text>
                <Text style={[styles.personSub, { color: palette.sub }]}>
                  Set a monthly reminder to keep your trips &amp; memories safe
                </Text>
              </View>
              <View style={[styles.pill, { backgroundColor: palette.warmSoft }]}>
                <Text style={[styles.pillText, { color: palette.warm }]}>Set ›</Text>
              </View>
            </Pressable>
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
                  Restore trips, bills, and memories from a backup file
                </Text>
              </View>
              <View style={[styles.pill, { backgroundColor: palette.card }]}>
                <Text style={[styles.pillText, { color: palette.ink }]}>Import</Text>
              </View>
            </Pressable>
          </View>
        </GlassSurface>
      </ScrollView>

      {/* Currency Picker Modal */}
      <Modal
        visible={currencyModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCurrencyModalOpen(false)}
      >
        <Pressable
          style={[styles.modalBackdrop, { backgroundColor: modalBackdropBg }]}
          onPress={() => setCurrencyModalOpen(false)}
        >
          <Pressable
            style={{ width: '100%', maxWidth: 520, alignSelf: 'center' }}
            onPress={(e) => e.stopPropagation()}
          >
            <GlassSurface variant="modal" borderRadius={22} style={styles.modalCard}>
              <Text style={[styles.modalTitle, { color: palette.ink }]}>
                Select Default Currency
              </Text>
              <ScrollView style={{ maxHeight: 320 }}>
                {CURRENCIES.map((c) => {
                  const selected = defaultCurrency === c.code;
                  return (
                    <Pressable
                      key={c.code}
                      onPress={async () => {
                        await setDefaultCurrency(c.code);
                        setCurrencyModalOpen(false);
                      }}
                      style={[
                        styles.currencyOpt,
                        {
                          backgroundColor: selected ? palette.accentSoft : modalTileBg,
                          borderWidth: 1,
                          borderColor: selected ? palette.accent : modalInputBorder,
                        },
                      ]}
                    >
                      <Text style={[styles.currencyOptText, { color: palette.ink }]}>
                        {c.code} ({c.symbol}) — {c.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              <Pressable
                onPress={() => setCurrencyModalOpen(false)}
                style={[styles.modalBtn, { flex: 0, backgroundColor: modalTileBg, marginTop: 4 }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.ink }]}>Close</Text>
              </Pressable>
            </GlassSurface>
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
        <KeyboardAwareContainer>
        <Pressable
          style={[styles.modalBackdrop, { backgroundColor: modalBackdropBg }]}
          onPress={() => setPersonModalOpen(false)}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            bounces={false}
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', width: '100%' }}
          >
          <Pressable
            style={{ width: '100%', maxWidth: 520, alignSelf: 'center' }}
            onPress={(e) => e.stopPropagation()}
          >
            <GlassSurface variant="modal" borderRadius={22} style={styles.modalCard}>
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
                  { backgroundColor: modalTileBg, color: palette.ink, borderColor: modalInputBorder },
                ]}
              />
              <TextInput
                value={phone}
                onChangeText={setPhone}
                placeholder="Phone number (optional)"
                keyboardType="phone-pad"
                placeholderTextColor={palette.muted}
                style={[
                  styles.input,
                  { backgroundColor: modalTileBg, color: palette.ink, borderColor: modalInputBorder },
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
                  { backgroundColor: modalTileBg, color: palette.ink, borderColor: modalInputBorder },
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
                  { backgroundColor: modalTileBg, color: palette.ink, borderColor: modalInputBorder },
                ]}
              />
              <View style={styles.modalActions}>
                <Pressable
                  onPress={() => setPersonModalOpen(false)}
                  style={[styles.modalBtn, { backgroundColor: modalTileBg }]}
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
            </GlassSurface>
          </Pressable>
          </ScrollView>
        </Pressable>
        </KeyboardAwareContainer>
      </Modal>

      {/* Export Backup Options Modal (Android) */}
      <Modal
        visible={exportModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setExportModalOpen(false)}
      >
        <Pressable
          style={[styles.modalBackdrop, { backgroundColor: modalBackdropBg }]}
          onPress={() => setExportModalOpen(false)}
        >
          <Pressable style={{ width: '100%', maxWidth: 420 }} onPress={(e) => e.stopPropagation()}>
            <GlassSurface variant="modal" borderRadius={22} style={styles.modalCard}>
              <Text style={[styles.modalTitle, { color: palette.ink }]}>
                Export Full Backup
              </Text>
              <Text style={[styles.rowSub, { color: palette.sub }]}>
                A copy is always kept inside Travelmate for one-tap restore.
              </Text>
              <Pressable
                onPress={() => void runExportBackup('folder')}
                style={[styles.personRow, { backgroundColor: palette.accentSoft }]}
              >
                <View style={styles.rowTextWrap}>
                  <Text style={[styles.personName, { color: palette.accent }]}>
                    📁 Save to Folder (Recommended)
                  </Text>
                  <Text style={[styles.personSub, { color: palette.sub }]}>
                    Pick Downloads or Documents so it is easy to find later
                  </Text>
                </View>
              </Pressable>
              <Pressable
                onPress={() => void runExportBackup('share')}
                style={[styles.personRow, { backgroundColor: modalTileBg }]}
              >
                <View style={styles.rowTextWrap}>
                  <Text style={[styles.personName, { color: palette.ink }]}>
                    ↗ Share Backup File
                  </Text>
                  <Text style={[styles.personSub, { color: palette.sub }]}>
                    Send to Google Drive, WhatsApp, Email, or another app
                  </Text>
                </View>
              </Pressable>
              <Pressable
                onPress={() => setExportModalOpen(false)}
                style={[styles.modalBtn, { backgroundColor: modalTileBg }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.ink }]}>Cancel</Text>
              </Pressable>
            </GlassSurface>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Restore Backup Modal (Saved In-App + Browse Files) */}
      <Modal
        visible={restoreModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setRestoreModalOpen(false)}
      >
        <Pressable
          style={[styles.modalBackdrop, { backgroundColor: modalBackdropBg }]}
          onPress={() => setRestoreModalOpen(false)}
        >
          <Pressable style={{ width: '100%', maxWidth: 420 }} onPress={(e) => e.stopPropagation()}>
            <GlassSurface variant="modal" borderRadius={22} style={styles.modalCard}>
              <Text style={[styles.modalTitle, { color: palette.ink }]}>
                Restore Backup
              </Text>
              {savedBackups.length > 0 ? (
                <View style={{ gap: 8 }}>
                  <Text style={[styles.sectionLabel, { color: palette.muted }]}>
                    SAVED ON THIS DEVICE ({savedBackups.length})
                  </Text>
                  <ScrollView style={{ maxHeight: 210 }} contentContainerStyle={{ gap: 8 }}>
                    {savedBackups.map((b) => (
                      <Pressable
                        key={b.uri}
                        onPress={() => void runRestoreFromUri(b)}
                        style={[styles.personRow, { backgroundColor: modalTileBg }]}
                      >
                        <View style={styles.rowTextWrap}>
                          <Text
                            style={[styles.personName, { color: palette.ink }]}
                            numberOfLines={1}
                          >
                            {b.name}
                          </Text>
                          <Text style={[styles.personSub, { color: palette.sub }]}>
                            {b.size > 0
                              ? `${(b.size / (1024 * 1024)).toFixed(2)} MB`
                              : 'JSON backup'}
                            {b.modifiedAt
                              ? ` • ${new Date(b.modifiedAt).toLocaleDateString()}`
                              : ''}
                          </Text>
                        </View>
                        <Text style={{ color: palette.accent, fontSize: 12, fontWeight: '800' }}>
                          Restore
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              ) : (
                <Text style={[styles.rowSub, { color: palette.sub }]}>
                  No in-app backups found yet. Browse your phone storage to import a .json backup.
                </Text>
              )}

              <Pressable
                onPress={runBrowseImportBackup}
                style={[styles.modalBtn, { backgroundColor: palette.accent }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.accentInk }]}>
                  Browse Files…
                </Text>
              </Pressable>
              <Text style={[styles.personSub, { color: palette.muted }]}>
                Tip: In Android&apos;s file picker, tap ☰ → Downloads or Documents. Folders inside Android/data are hidden by Android.
              </Text>
              <Pressable
                onPress={() => setRestoreModalOpen(false)}
                style={[styles.modalBtn, { backgroundColor: modalTileBg }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.ink }]}>Cancel</Text>
              </Pressable>
            </GlassSurface>
          </Pressable>
        </Pressable>
      </Modal>

      <AppLoadingOverlay
        visible={backupBusy}
        label="Processing backup..."
        sublabel="Preparing trips, expenses & photos"
      />
      <StorageOptimizerModal
        visible={storageModalOpen}
        onClose={() => setStorageModalOpen(false)}
        onChanged={loadData}
      />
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
  card: { borderRadius: 20, borderWidth: 1, padding: 16, gap: 12 },
  sectionLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  segmentedTrack: {
    flexDirection: 'row',
    borderRadius: 999,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  segmentedItem: {
    flex: 1,
    borderRadius: 999,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentedText: { fontSize: 13, fontWeight: '700' },
  themeGrid: { flexDirection: 'row', gap: 8 },
  themeCard: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 4,
  },
  themeIcon: { fontSize: 18 },
  themeLabel: { fontSize: 12, fontWeight: '800' },
  rowCard: {
    borderRadius: 18,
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
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, flexShrink: 0 },
  pillText: { fontSize: 12, fontWeight: '800' },
  dirHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  addBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, flexShrink: 0 },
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
