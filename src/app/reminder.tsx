import DateTimePicker, {
  DateTimePickerAndroid,
} from '@react-native-community/datetimepicker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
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
import { LiquidBackdrop } from '@/components/LiquidBackdrop';

import {
  createReminderRecord,
  deleteReminderRecord,
  getScrapbookEntry,
  getTripById,
  listReminders,
  type ReminderRecord,
} from '@/db/repository';
import { toLocalDateKey } from '@/domain/tripInsights';
import {
  cancelLocalReminder,
  scheduleLocalReminder,
  type ReminderRepeatRule,
} from '@/services/notifications';
import { useAppTheme } from '@/theme/ThemeProvider';
import { useResponsive } from '@/theme/responsive';
import { RADII } from '@/theme/tokens';

interface PresetOption {
  id: string;
  label: string;
  resolveDate: () => Date;
}

function nextWeekdayAt(targetDay: number, hour: number, minute: number): Date {
  const d = new Date();
  const diff = (targetDay - d.getDay() + 7) % 7 || 7;
  d.setDate(d.getDate() + diff);
  d.setHours(hour, minute, 0, 0);
  return d;
}

const PRESETS: PresetOption[] = [
  {
    id: '1hr',
    label: 'In 1 Hour',
    resolveDate: () => new Date(Date.now() + 60 * 60 * 1000),
  },
  {
    id: 'tonight',
    label: 'Tonight 7:00 PM',
    resolveDate: () => {
      const d = new Date();
      d.setHours(19, 0, 0, 0);
      if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
      return d;
    },
  },
  {
    id: 'tomorrow',
    label: 'Tomorrow 9:00 AM',
    resolveDate: () => {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
      return d;
    },
  },
  {
    id: 'sat',
    label: 'Weekend 10:00 AM',
    resolveDate: () => nextWeekdayAt(6, 10, 0),
  },
];

const REPEAT_OPTIONS: { id: ReminderRepeatRule; label: string }[] = [
  { id: 'once', label: 'Once' },
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
];

export default function ReminderScreen() {
  const { palette } = useAppTheme();
  const { formMaxWidth, horizontalPadding } = useResponsive();
  const router = useRouter();
  const params = useLocalSearchParams<{
    targetType?: 'scrapbook' | 'settlement';
    targetId?: string;
  }>();

  const [targetType, setTargetType] = useState<'scrapbook' | 'settlement'>(
    params.targetType === 'settlement' ? 'settlement' : 'scrapbook'
  );
  const [targetId] = useState(params.targetId ?? '');
  const [itemTitle, setItemTitle] = useState('Travelmate Reminder');
  const [itemSub, setItemSub] = useState('Tap to open item');
  const [selectedPreset, setSelectedPreset] = useState<string>('tomorrow');
  const [customDate, setCustomDate] = useState<Date>(() => PRESETS[2].resolveDate());
  const [repeatRule, setRepeatRule] = useState<ReminderRepeatRule>('once');
  const [priority, setPriority] = useState<'normal' | 'important'>('normal');
  const [iosPickerMode, setIosPickerMode] = useState<'date' | 'time' | null>(null);
  const [existing, setExisting] = useState<ReminderRecord[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  useEffect(() => {
    listReminders().then((rows) => {
      setExisting(
        targetId ? rows.filter((r) => r.targetId === targetId) : rows
      );
    });
  }, [targetId]);

  useEffect(() => {
    if (!targetId) return;
    if (targetType === 'scrapbook') {
      getScrapbookEntry(targetId).then((e) => {
        if (e) {
          setItemTitle(e.title);
          setItemSub(e.caption || 'Tap to view your marked photo & notes');
        }
      });
    } else {
      getTripById(targetId).then((t) => {
        if (t) {
          setItemTitle(`${t.emoji} Settle ${t.title}`);
          setItemSub('Tap to review and settle trip balances');
        }
      });
    }
  }, [targetType, targetId]);

  const effectiveDate = useMemo(() => {
    if (selectedPreset === 'custom') return customDate;
    const preset = PRESETS.find((p) => p.id === selectedPreset);
    return preset ? preset.resolveDate() : customDate;
  }, [selectedPreset, customDate]);

  const formattedWhen = useMemo(() => {
    return effectiveDate.toLocaleString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }, [effectiveDate]);

  const applyPickedDatePart = (picked: Date) => {
    setSelectedPreset('custom');
    setCustomDate((prev) => {
      const next = new Date(prev);
      next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
      return next;
    });
  };

  const applyPickedTimePart = (picked: Date) => {
    setSelectedPreset('custom');
    setCustomDate((prev) => {
      const next = new Date(prev);
      next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
      return next;
    });
  };

  const openNativePicker = (mode: 'date' | 'time') => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: effectiveDate,
        mode,
        is24Hour: false,
        minimumDate: mode === 'date' ? new Date() : undefined,
        onChange: (event, selected) => {
          if (event.type !== 'set' || !selected) return;
          if (mode === 'date') applyPickedDatePart(selected);
          else applyPickedTimePart(selected);
        },
      });
      return;
    }
    if (Platform.OS === 'ios') {
      setIosPickerMode((cur) => (cur === mode ? null : mode));
    }
  };

  const formattedDateOnly = useMemo(() => {
    return effectiveDate.toLocaleDateString(undefined, {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }, [effectiveDate]);

  const formattedTimeOnly = useMemo(() => {
    return effectiveDate.toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
  }, [effectiveDate]);

  const webDateValue = useMemo(() => toLocalDateKey(effectiveDate), [effectiveDate]);
  const webTimeValue = useMemo(() => {
    const hh = String(effectiveDate.getHours()).padStart(2, '0');
    const mm = String(effectiveDate.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }, [effectiveDate]);

  const handleSchedule = async () => {
    const triggerDate = new Date(effectiveDate);
    if (triggerDate.getTime() <= Date.now() && repeatRule === 'once') {
      triggerDate.setTime(Date.now() + 60 * 1000);
    }
    const cleanTitle = itemTitle.trim() || 'Travelmate Reminder';
    const notifTitle =
      priority === 'important' ? `⚡ ${cleanTitle}` : `⏰ ${cleanTitle}`;
    const notifBody = itemSub.trim() || 'Tap to open in Travelmate';

    const notificationId = await scheduleLocalReminder({
      title: notifTitle,
      body: notifBody,
      triggerDate,
      repeatRule,
      targetType,
      targetId: targetId || 'home',
    });

    if (!notificationId) {
      setConfirmDialog({
        title: 'Notification Permission Needed',
        message: 'Enable notifications in device settings to receive reminders.',
        hideCancel: true,
      });
      return;
    }

    const created = await createReminderRecord({
      targetType,
      targetId: targetId || 'home',
      notificationId,
      triggerAt: triggerDate.toISOString(),
      repeatRule,
      title: notifTitle,
      body: notifBody,
    });
    setExisting((prev) => [created, ...prev]);

    setConfirmDialog({
      title: 'Reminder Scheduled',
      message: `${formattedWhen} (${repeatRule})`,
      confirmLabel: 'Done',
      hideCancel: true,
      onConfirm: () => router.back(),
    });
  };

  const boundStyle = {
    width: '100%' as const,
    maxWidth: formMaxWidth,
    alignSelf: 'center' as const,
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <LiquidBackdrop />
      <View style={[styles.topBar, boundStyle, { paddingHorizontal: horizontalPadding }]}>
        <Pressable onPress={() => router.back()}>
          <GlassSurface borderRadius={999} style={styles.pillBtn}>
            <Text style={[styles.pillBtnText, { color: palette.ink }]}>← Back</Text>
          </GlassSurface>
        </Pressable>
        <Text style={[styles.headerTitle, { color: palette.ink }]}>Reminder</Text>
        <Pressable
          onPress={handleSchedule}
          style={[styles.pillBtn, { backgroundColor: palette.accent }]}
        >
          <Text style={[styles.pillBtnText, { color: palette.accentInk }]}>Set</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          boundStyle,
          { paddingHorizontal: horizontalPadding },
        ]}
      >
        <View style={[styles.switcher, { backgroundColor: palette.tile }]}>
          <Pressable
            onPress={() => setTargetType('scrapbook')}
            style={[
              styles.switchItem,
              targetType === 'scrapbook' && { backgroundColor: palette.card },
            ]}
          >
            <Text
              style={[
                styles.switchText,
                {
                  color:
                    targetType === 'scrapbook' ? palette.warm : palette.sub,
                },
              ]}
            >
              📷 Scrapbook Item
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setTargetType('settlement')}
            style={[
              styles.switchItem,
              targetType === 'settlement' && { backgroundColor: palette.card },
            ]}
          >
            <Text
              style={[
                styles.switchText,
                {
                  color:
                    targetType === 'settlement' ? palette.accent : palette.sub,
                },
              ]}
            >
              💸 Trip Settlement
            </Text>
          </Pressable>
        </View>

        {/* Editable Title & Note Card */}
        <GlassSurface variant="card" borderRadius={18} style={styles.card}>
          <Text style={[styles.sectionLabel, { color: palette.muted }]}>
            REMINDER DETAILS
          </Text>
          <View style={styles.inputRow}>
            <View
              style={[
                styles.targetIcon,
                {
                  backgroundColor:
                    targetType === 'scrapbook'
                      ? palette.warmSoft
                      : palette.accentSoft,
                },
              ]}
            >
              <Text style={{ fontSize: 22 }}>
                {targetType === 'scrapbook' ? '📷' : '🌴'}
              </Text>
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              <TextInput
                value={itemTitle}
                onChangeText={setItemTitle}
                placeholder="Reminder title..."
                placeholderTextColor={palette.muted}
                style={[
                  styles.titleInput,
                  {
                    color: palette.ink,
                    backgroundColor: palette.tile,
                    borderColor: palette.border,
                  },
                ]}
              />
              <TextInput
                value={itemSub}
                onChangeText={setItemSub}
                placeholder="Optional note..."
                placeholderTextColor={palette.muted}
                multiline
                style={[
                  styles.noteInput,
                  {
                    color: palette.sub,
                    backgroundColor: palette.tile,
                    borderColor: palette.border,
                  },
                ]}
              />
            </View>
          </View>
        </GlassSurface>

        {/* Time Presets + Custom Date/Time Stepper */}
        <GlassSurface variant="card" borderRadius={18} style={styles.card}>
          <Text style={[styles.sectionLabel, { color: palette.muted }]}>
            WHEN TO REMIND
          </Text>
          <View style={styles.presetGrid}>
            {PRESETS.map((p) => {
              const active = selectedPreset === p.id;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => {
                    setSelectedPreset(p.id);
                    setCustomDate(p.resolveDate());
                  }}
                  style={[
                    styles.presetBtn,
                    {
                      backgroundColor: active ? palette.warmSoft : palette.tile,
                      borderColor: active ? palette.warm : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.presetText,
                      { color: active ? palette.warm : palette.ink },
                    ]}
                  >
                    ⏰ {p.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Native Date & Time Picker Cards */}
          {Platform.OS === 'web' ? (
            <View style={styles.pickerPairRow}>
              <View
                style={[
                  styles.pickerTile,
                  {
                    backgroundColor: palette.tile,
                    borderColor: selectedPreset === 'custom' ? palette.warm : palette.border,
                  },
                ]}
              >
                <Text style={[styles.pickerTileLabel, { color: palette.muted }]}>📅 DATE</Text>
                {React.createElement('input', {
                  type: 'date',
                  value: webDateValue,
                  min: toLocalDateKey(),
                  onChange: (e: any) => {
                    const val = e?.target?.value;
                    if (!val) return;
                    const [y, m, d] = val.split('-').map(Number);
                    if (y && m && d) applyPickedDatePart(new Date(y, m - 1, d));
                  },
                  style: {
                    backgroundColor: 'transparent',
                    color: palette.ink,
                    border: 'none',
                    fontSize: 13,
                    fontWeight: 800,
                    outline: 'none',
                    width: '100%',
                  },
                })}
              </View>
              <View
                style={[
                  styles.pickerTile,
                  {
                    backgroundColor: palette.tile,
                    borderColor: selectedPreset === 'custom' ? palette.warm : palette.border,
                  },
                ]}
              >
                <Text style={[styles.pickerTileLabel, { color: palette.muted }]}>🕒 TIME</Text>
                {React.createElement('input', {
                  type: 'time',
                  value: webTimeValue,
                  onChange: (e: any) => {
                    const val = e?.target?.value;
                    if (!val) return;
                    const [hh, mm] = val.split(':').map(Number);
                    if (Number.isFinite(hh) && Number.isFinite(mm)) {
                      const d = new Date(effectiveDate);
                      d.setHours(hh, mm, 0, 0);
                      applyPickedTimePart(d);
                    }
                  },
                  style: {
                    backgroundColor: 'transparent',
                    color: palette.ink,
                    border: 'none',
                    fontSize: 13,
                    fontWeight: 800,
                    outline: 'none',
                    width: '100%',
                  },
                })}
              </View>
            </View>
          ) : (
            <View style={styles.pickerPairRow}>
              <Pressable
                onPress={() => openNativePicker('date')}
                style={[
                  styles.pickerTile,
                  {
                    backgroundColor: palette.tile,
                    borderColor: selectedPreset === 'custom' ? palette.warm : palette.border,
                  },
                ]}
              >
                <Text style={[styles.pickerTileLabel, { color: palette.muted }]}>📅 DATE</Text>
                <Text style={[styles.pickerTileValue, { color: palette.ink }]}>
                  {formattedDateOnly} ▾
                </Text>
              </Pressable>

              <Pressable
                onPress={() => openNativePicker('time')}
                style={[
                  styles.pickerTile,
                  {
                    backgroundColor: palette.tile,
                    borderColor: selectedPreset === 'custom' ? palette.warm : palette.border,
                  },
                ]}
              >
                <Text style={[styles.pickerTileLabel, { color: palette.muted }]}>🕒 TIME</Text>
                <Text style={[styles.pickerTileValue, { color: palette.ink }]}>
                  {formattedTimeOnly} ▾
                </Text>
              </Pressable>
            </View>
          )}

          {Platform.OS === 'ios' && iosPickerMode ? (
            <View style={[styles.customBox, { backgroundColor: palette.tile, borderColor: palette.border }]}>
              <DateTimePicker
                value={effectiveDate}
                mode={iosPickerMode}
                display="spinner"
                minimumDate={iosPickerMode === 'date' ? new Date() : undefined}
                onChange={(_, selected) => {
                  if (!selected) return;
                  if (iosPickerMode === 'date') applyPickedDatePart(selected);
                  else applyPickedTimePart(selected);
                }}
              />
            </View>
          ) : null}

          {/* Repeat Frequency */}
          <View
            style={[
              styles.repeatRow,
              { backgroundColor: palette.tile, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.repeatLabel, { color: palette.sub }]}>Repeat</Text>
            <View style={styles.repeatBtns}>
              {REPEAT_OPTIONS.map((r) => {
                const active = repeatRule === r.id;
                return (
                  <Pressable
                    key={r.id}
                    onPress={() => setRepeatRule(r.id)}
                    style={[
                      styles.repeatChip,
                      {
                        backgroundColor: active ? palette.ink : palette.card,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.repeatChipText,
                        { color: active ? palette.bg : palette.sub },
                      ]}
                    >
                      {r.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Priority Toggle */}
          <View
            style={[
              styles.repeatRow,
              { backgroundColor: palette.tile, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.repeatLabel, { color: palette.sub }]}>Priority</Text>
            <View style={styles.repeatBtns}>
              {(
                [
                  { id: 'normal', label: '🔔 Normal' },
                  { id: 'important', label: '⚡ Important' },
                ] as const
              ).map((p) => {
                const active = priority === p.id;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => setPriority(p.id)}
                    style={[
                      styles.repeatChip,
                      {
                        backgroundColor: active ? palette.warm : palette.card,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.repeatChipText,
                        { color: active ? '#141413' : palette.sub },
                      ]}
                    >
                      {p.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </GlassSurface>

        {/* Notification Preview */}
        <GlassSurface variant="card" borderRadius={18} style={styles.card}>
          <Text style={[styles.sectionLabel, { color: palette.muted }]}>
            NOTIFICATION PREVIEW
          </Text>
          <View
            style={[
              styles.notifBox,
              { backgroundColor: palette.tile, borderColor: palette.border },
            ]}
          >
            <View style={styles.notifTop}>
              <Text style={[styles.notifApp, { color: palette.accent }]}>
                Travelmate • {formattedWhen}
              </Text>
              <Text style={[styles.notifRepeat, { color: palette.muted }]}>
                {repeatRule.toUpperCase()}
              </Text>
            </View>
            <Text style={[styles.notifTitle, { color: palette.ink }]}>
              {priority === 'important' ? '⚡' : '⏰'} {itemTitle || 'Travelmate Reminder'}
            </Text>
            <Text style={[styles.notifBody, { color: palette.sub }]}>
              {itemSub || 'Tap to open in Travelmate'}
            </Text>
          </View>
        </GlassSurface>

        {/* Existing Scheduled Reminders */}
        {existing.length > 0 ? (
          <GlassSurface variant="card" borderRadius={18} style={styles.card}>
            <Text style={[styles.sectionLabel, { color: palette.muted }]}>
              SCHEDULED ({existing.length})
            </Text>
            {existing.map((rem) => (
              <View
                key={rem.id}
                style={[styles.remRow, { backgroundColor: palette.tile }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.remTitle, { color: palette.ink }]}>
                    {rem.title}
                  </Text>
                  <Text style={[styles.remSub, { color: palette.sub }]}>
                    {new Date(rem.triggerAt).toLocaleString()} • {rem.repeatRule}
                  </Text>
                </View>
                <Pressable
                  onPress={async () => {
                    await cancelLocalReminder(rem.notificationId);
                    await deleteReminderRecord(rem.id);
                    setExisting((prev) => prev.filter((x) => x.id !== rem.id));
                  }}
                >
                  <Text style={[styles.cancelText, { color: palette.danger }]}>
                    Cancel
                  </Text>
                </Pressable>
              </View>
            ))}
          </GlassSurface>
        ) : null}
      </ScrollView>

      <GlassSurface
        variant="dock"
        borderRadius={0}
        style={[
          styles.bottomBar,
          { borderLeftWidth: 0, borderRightWidth: 0, borderBottomWidth: 0 },
        ]}
      >
        <Pressable
          onPress={handleSchedule}
          style={[styles.scheduleBtn, { backgroundColor: palette.warm }]}
        >
          <Text style={styles.scheduleText}>
            ⏰ Schedule Reminder ({formattedWhen})
          </Text>
        </Pressable>
      </GlassSurface>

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
  },
  pillBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  pillBtnText: { fontSize: 12, fontWeight: '700' },
  headerTitle: { fontSize: 15, fontWeight: '800' },
  scroll: { padding: 16, gap: 12 },
  switcher: { flexDirection: 'row', padding: 4, borderRadius: 14, gap: 4 },
  switchItem: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  switchText: { fontSize: 12, fontWeight: '700' },
  targetCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  targetIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  titleInput: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13.5,
    fontWeight: '700',
  },
  noteInput: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 12.5,
    minHeight: 46,
    textAlignVertical: 'top',
  },
  customBox: {
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    gap: 10,
  },
  customHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  customValue: { fontSize: 12, fontWeight: '800' },
  stepperGrid: { flexDirection: 'row', gap: 8 },
  stepperCol: { flex: 1, gap: 4 },
  stepperTitle: { fontSize: 10.5, fontWeight: '700', textAlign: 'center' },
  stepperRow: { flexDirection: 'row', gap: 4 },
  stepBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    alignItems: 'center',
  },
  stepBtnText: { fontSize: 11, fontWeight: '800' },
  timeChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  timeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pickerPairRow: { flexDirection: 'row', gap: 10 },
  pickerTile: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  pickerTileLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  pickerTileValue: { fontSize: 13, fontWeight: '800' },
  timeCell: {
    width: '15%',
    flexGrow: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  card: { borderRadius: RADII.card, borderWidth: 1, padding: 14, gap: 10 },
  sectionLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
  },
  presetBtn: {
    flexBasis: '48%',
    flexGrow: 1,
    padding: 11,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  presetText: { fontSize: 12, fontWeight: '800' },
  repeatRow: {
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  repeatLabel: { fontSize: 12, fontWeight: '700' },
  repeatBtns: { flexDirection: 'row', gap: 6 },
  repeatChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 },
  repeatChipText: { fontSize: 11, fontWeight: '800' },
  notifBox: { padding: 12, borderRadius: 14, borderWidth: 1, gap: 4 },
  notifTop: { flexDirection: 'row', justifyContent: 'space-between' },
  notifApp: { fontSize: 11, fontWeight: '800' },
  notifRepeat: { fontSize: 11 },
  notifTitle: { fontSize: 13, fontWeight: '800' },
  notifBody: { fontSize: 12 },
  remRow: {
    padding: 11,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  remTitle: { fontSize: 12, fontWeight: '800' },
  remSub: { fontSize: 11, marginTop: 2 },
  cancelText: { fontSize: 12, fontWeight: '800' },
  bottomBar: { padding: 14, borderTopWidth: 1 },
  scheduleBtn: {
    paddingVertical: 14,
    borderRadius: 16,
    alignItems: 'center',
  },
  scheduleText: { color: '#141413', fontSize: 13, fontWeight: '900' },
});
