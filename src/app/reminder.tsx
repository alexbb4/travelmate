import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmDialog, type ConfirmDialogState } from '@/components/ConfirmDialog';

import {
  createReminderRecord,
  deleteReminderRecord,
  getScrapbookEntry,
  getTripById,
  listReminders,
  type ReminderRecord,
} from '@/db/repository';
import {
  cancelLocalReminder,
  scheduleLocalReminder,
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
    label: 'Sat 10:00 AM',
    resolveDate: () => nextWeekdayAt(6, 10, 0),
  },
  {
    id: 'mon',
    label: 'Next Mon 9:00 AM',
    resolveDate: () => nextWeekdayAt(1, 9, 0),
  },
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
  const [selectedPreset, setSelectedPreset] = useState<string>('sat');
  const [repeatRule, setRepeatRule] = useState<'once' | 'weekly'>('once');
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
          setItemSub('Tap to review balances & send on WhatsApp');
        }
      });
    }
  }, [targetType, targetId]);

  const activePreset = useMemo(
    () => PRESETS.find((p) => p.id === selectedPreset) ?? PRESETS[2],
    [selectedPreset]
  );

  const handleSchedule = async () => {
    const triggerDate = activePreset.resolveDate();
    const notifTitle =
      targetType === 'scrapbook' ? `⏰ ${itemTitle}` : `⏰ ${itemTitle}`;
    const notifBody = itemSub;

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
        message: 'Enable notifications in Android Settings so reminders can fire.',
        hideCancel: true,
      });
      return;
    }

    await createReminderRecord({
      targetType,
      targetId: targetId || 'home',
      notificationId,
      triggerAt: triggerDate.toISOString(),
      repeatRule,
      title: notifTitle,
      body: notifBody,
    });

    setConfirmDialog({
      title: 'Reminder Scheduled',
      message: `${activePreset.label} (${repeatRule})`,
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
      <View style={[styles.topBar, boundStyle, { paddingHorizontal: horizontalPadding }]}>
        <Pressable
          onPress={() => router.back()}
          style={[styles.pillBtn, { backgroundColor: palette.tile }]}
        >
          <Text style={[styles.pillBtnText, { color: palette.ink }]}>← Back</Text>
        </Pressable>
        <Text style={[styles.headerTitle, { color: palette.ink }]}>Item Reminder</Text>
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

        {/* Target Preview Card */}
        <View
          style={[
            styles.targetCard,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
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
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[styles.targetTitle, { color: palette.ink }]} numberOfLines={1}>
              {itemTitle}
            </Text>
            <Text style={[styles.targetSub, { color: palette.sub }]} numberOfLines={1}>
              {itemSub}
            </Text>
          </View>
        </View>

        {/* Time Presets */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.sectionLabel, { color: palette.muted }]}>
            WHEN TO REMIND
          </Text>
          <View style={styles.presetGrid}>
            {PRESETS.map((p) => {
              const active = selectedPreset === p.id;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => setSelectedPreset(p.id)}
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

          <View
            style={[
              styles.repeatRow,
              { backgroundColor: palette.tile, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.repeatLabel, { color: palette.sub }]}>Repeat</Text>
            <View style={styles.repeatBtns}>
              {(['once', 'weekly'] as const).map((r) => {
                const active = repeatRule === r;
                return (
                  <Pressable
                    key={r}
                    onPress={() => setRepeatRule(r)}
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
                      {r === 'once' ? 'Once' : 'Weekly'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        {/* Android Notification Preview */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.sectionLabel, { color: palette.muted }]}>
            ANDROID NOTIFICATION PREVIEW
          </Text>
          <View
            style={[
              styles.notifBox,
              { backgroundColor: palette.tile, borderColor: palette.border },
            ]}
          >
            <View style={styles.notifTop}>
              <Text style={[styles.notifApp, { color: palette.accent }]}>
                Travelmate • {activePreset.label}
              </Text>
              <Text style={[styles.notifRepeat, { color: palette.muted }]}>
                {repeatRule === 'once' ? 'Once' : 'Weekly'}
              </Text>
            </View>
            <Text style={[styles.notifTitle, { color: palette.ink }]}>
              ⏰ {itemTitle}
            </Text>
            <Text style={[styles.notifBody, { color: palette.sub }]}>{itemSub}</Text>
          </View>
        </View>

        {/* Existing Scheduled Reminders */}
        {existing.length > 0 ? (
          <View
            style={[
              styles.card,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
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
          </View>
        ) : null}
      </ScrollView>

      <View
        style={[
          styles.bottomBar,
          { backgroundColor: palette.card, borderTopColor: palette.border },
        ]}
      >
        <Pressable
          onPress={handleSchedule}
          style={[styles.scheduleBtn, { backgroundColor: palette.warm }]}
        >
          <Text style={styles.scheduleText}>
            ⏰ Schedule Reminder ({activePreset.label})
          </Text>
        </Pressable>
      </View>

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
  pillBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: RADII.pill },
  pillBtnText: { fontSize: 12, fontWeight: '800' },
  headerTitle: { fontSize: 15, fontWeight: '800' },
  scroll: { padding: 16, gap: 12 },
  switcher: { flexDirection: 'row', padding: 4, borderRadius: 16, gap: 4 },
  switchItem: { flex: 1, paddingVertical: 8, borderRadius: 12, alignItems: 'center' },
  switchText: { fontSize: 12, fontWeight: '700' },
  targetCard: {
    borderRadius: RADII.card,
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
  targetTitle: { fontSize: 14, fontWeight: '800' },
  targetSub: { fontSize: 12 },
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
