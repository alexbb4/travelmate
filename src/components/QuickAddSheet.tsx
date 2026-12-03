import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

interface QuickAddSheetProps {
  visible: boolean;
  onClose: () => void;
  onSnapPhoto: () => void;
  onPickGallery: () => void;
  onAddExpense: () => void;
  onNewTrip: () => void;
}

export function QuickAddSheet({
  visible,
  onClose,
  onSnapPhoto,
  onPickGallery,
  onAddExpense,
  onNewTrip,
}: QuickAddSheetProps) {
  const { palette } = useAppTheme();

  const actions = [
    {
      icon: '📸',
      title: 'Snap Scrapbook Photo',
      sub: 'Capture via camera & mark up directly',
      tint: palette.warmSoft,
      textTint: palette.warm,
      onPress: onSnapPhoto,
    },
    {
      icon: '🖼️',
      title: 'Pick from Gallery',
      sub: 'Annotate an existing photo & optionally tag a trip',
      tint: palette.tile,
      textTint: palette.ink,
      onPress: onPickGallery,
    },
    {
      icon: '💸',
      title: 'Fast Add Expense',
      sub: 'Log bill with numpad & partial split',
      tint: palette.accentSoft,
      textTint: palette.accent,
      onPress: onAddExpense,
    },
    {
      icon: '🧳',
      title: 'Create New Trip',
      sub: 'Pick saved friends & trip currency',
      tint: palette.tile,
      textTint: palette.ink,
      onPress: onNewTrip,
    },
  ];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.sheet,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={[styles.handle, { backgroundColor: palette.border }]} />
          <Text style={[styles.title, { color: palette.ink }]}>Quick Action</Text>
          <View style={styles.list}>
            {actions.map((act) => (
              <Pressable
                key={act.title}
                onPress={() => {
                  onClose();
                  act.onPress();
                }}
                style={({ pressed }) => [
                  styles.row,
                  {
                    backgroundColor: palette.tile,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <View style={[styles.iconBox, { backgroundColor: act.tint }]}>
                  <Text style={styles.icon}>{act.icon}</Text>
                </View>
                <View style={styles.rowText}>
                  <Text style={[styles.rowTitle, { color: palette.ink }]}>{act.title}</Text>
                  <Text style={[styles.rowSub, { color: palette.sub }]}>{act.sub}</Text>
                </View>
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
    padding: 18,
    gap: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: 4,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
  },
  list: {
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: RADII.tile,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    fontSize: 20,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  rowSub: {
    fontSize: 12,
  },
});
