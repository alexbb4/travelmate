import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

const REMINDER_CHANNEL_ID = 'travelmate-reminders';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function ensureNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
      name: 'Travelmate Reminders',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 150, 200],
    });
  }

  const existing = await Notifications.getPermissionsAsync();
  if (existing.status === 'granted') return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.status === 'granted';
}

export type ReminderRepeatRule = 'once' | 'daily' | 'weekly' | 'monthly';

export interface ScheduleReminderInput {
  title: string;
  body: string;
  triggerDate: Date;
  repeatRule: ReminderRepeatRule;
  targetType: 'scrapbook' | 'settlement';
  targetId: string;
}

export async function scheduleLocalReminder(
  input: ScheduleReminderInput
): Promise<string | null> {
  const granted = await ensureNotificationPermissions();
  if (!granted) {
    return null;
  }

  const data = {
    targetType: input.targetType,
    targetId: input.targetId,
  };

  const content = {
    title: input.title,
    body: input.body,
    data,
    sound: 'default' as const,
  };

  if (input.repeatRule === 'daily') {
    return Notifications.scheduleNotificationAsync({
      content,
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        channelId: Platform.OS === 'android' ? REMINDER_CHANNEL_ID : undefined,
        hour: input.triggerDate.getHours(),
        minute: input.triggerDate.getMinutes(),
      },
    });
  }

  if (input.repeatRule === 'weekly') {
    const jsDay = input.triggerDate.getDay(); // 0=Sun..6=Sat
    const expoWeekday = jsDay + 1; // 1=Sun..7=Sat
    return Notifications.scheduleNotificationAsync({
      content,
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        channelId: Platform.OS === 'android' ? REMINDER_CHANNEL_ID : undefined,
        weekday: expoWeekday,
        hour: input.triggerDate.getHours(),
        minute: input.triggerDate.getMinutes(),
      },
    });
  }

  if (input.repeatRule === 'monthly') {
    return Notifications.scheduleNotificationAsync({
      content,
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.MONTHLY,
        channelId: Platform.OS === 'android' ? REMINDER_CHANNEL_ID : undefined,
        day: input.triggerDate.getDate(),
        hour: input.triggerDate.getHours(),
        minute: input.triggerDate.getMinutes(),
      },
    });
  }

  return Notifications.scheduleNotificationAsync({
    content,
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      channelId: Platform.OS === 'android' ? REMINDER_CHANNEL_ID : undefined,
      date: input.triggerDate,
    },
  });
}

export async function cancelLocalReminder(notificationId: string | null): Promise<void> {
  if (!notificationId) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch {
    // Ignore if already fired or dismissed
  }
}
