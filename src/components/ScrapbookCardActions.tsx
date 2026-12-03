import React from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import type { ScrapbookEntry } from '@/db/repository';
import { useAppTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

interface ScrapbookCardActionsProps {
  entry: ScrapbookEntry | null;
  tripLabel: string;
  onClose: () => void;
  onLinkTrip: (entry: ScrapbookEntry) => void;
  onEditMarkup: (entry: ScrapbookEntry) => void;
  onSharePostcard: (entry: ScrapbookEntry) => void;
  onSetReminder: (entry: ScrapbookEntry) => void;
  onDelete: (entry: ScrapbookEntry) => void;
}

export function ScrapbookCardActions({
  entry,
  tripLabel,
  onClose,
  onLinkTrip,
  onEditMarkup,
  onSharePostcard,
  onSetReminder,
  onDelete,
}: ScrapbookCardActionsProps) {
  const { palette } = useAppTheme();

  if (!entry) return null;

  const actions = [
    {
      icon: '🔗',
      label: `Link to Trip (${tripLabel})`,
      bg: palette.accentSoft,
      color: palette.accent,
      onPress: () => onLinkTrip(entry),
    },
    {
      icon: '✏️',
      label: 'Edit Markups & Notes',
      bg: palette.tile,
      color: palette.ink,
      onPress: () => onEditMarkup(entry),
    },
    {
      icon: '📤',
      label: 'Share Postcard (IG / WA)',
      bg: palette.tile,
      color: palette.ink,
      onPress: () => onSharePostcard(entry),
    },
    {
      icon: '⏰',
      label: 'Set Reminder',
      bg: palette.warmSoft,
      color: palette.warm,
      onPress: () => onSetReminder(entry),
    },
    {
      icon: '🗑️',
      label: 'Delete Snap',
      bg: palette.dangerSoft,
      color: palette.danger,
      onPress: () => onDelete(entry),
    },
  ];

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.sheet,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={[styles.handle, { backgroundColor: palette.border }]} />

          <View style={styles.previewRow}>
            <Image source={{ uri: entry.imageUri }} style={styles.thumb} resizeMode="cover" />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.title, { color: palette.ink }]} numberOfLines={1}>
                {entry.title}
              </Text>
              <Text style={[styles.meta, { color: palette.sub }]} numberOfLines={1}>
                {tripLabel} • {new Date(entry.createdAt).toLocaleDateString()}
              </Text>
            </View>
          </View>

          <View style={styles.list}>
            {actions.map((act) => (
              <Pressable
                key={act.label}
                onPress={() => {
                  onClose();
                  act.onPress();
                }}
                style={({ pressed }) => [
                  styles.actionRow,
                  { backgroundColor: act.bg, opacity: pressed ? 0.8 : 1 },
                ]}
              >
                <Text style={styles.actionIcon}>{act.icon}</Text>
                <Text style={[styles.actionLabel, { color: act.color }]}>
                  {act.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
    padding: 12,
  },
  sheet: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    borderRadius: RADII.card + 4,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  thumb: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#1C1917',
  },
  title: { fontSize: 15, fontWeight: '800' },
  meta: { fontSize: 12 },
  list: { gap: 8 },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: RADII.tile,
  },
  actionIcon: { fontSize: 16 },
  actionLabel: { fontSize: 13, fontWeight: '800' },
});
