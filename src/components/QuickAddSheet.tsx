import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { GlassSurface } from '@/components/GlassSurface';
import type { Trip } from '@/db/repository';
import { useAppTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

interface QuickAddSheetProps {
  visible: boolean;
  activeTrip?: Trip | null;
  onClose: () => void;
  onSnapPhoto: () => void;
  onPickGallery: () => void;
  onAddExpense: () => void;
  onNewTrip: () => void;
}

export function QuickAddSheet({
  visible,
  activeTrip = null,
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
      title: 'Take Photo',
      sub: 'Capture with camera and add notes',
      tint: palette.warmSoft,
      textTint: palette.warm,
      onPress: onSnapPhoto,
    },
    {
      icon: '🖼️',
      title: 'Choose from Gallery',
      sub: 'Pick an existing photo and link to a trip',
      tint: palette.tile,
      textTint: palette.ink,
      onPress: onPickGallery,
    },
    {
      icon: '💸',
      title: 'Add Expense',
      sub: 'Log a bill and split with trip members',
      tint: palette.accentSoft,
      textTint: palette.accent,
      onPress: onAddExpense,
    },
    {
      icon: '🧳',
      title: 'New Trip',
      sub: 'Set dates, currency & travel companions',
      tint: palette.tile,
      textTint: palette.ink,
      onPress: onNewTrip,
    },
  ];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[
          styles.backdrop,
          { backgroundColor: palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)' },
        ]}
        onPress={onClose}
      >
        <Pressable onPress={(e) => e.stopPropagation()}>
          <GlassSurface variant="modal" borderRadius={24} style={styles.sheet}>
          <View style={[styles.handle, { backgroundColor: palette.border }]} />
          <Text style={[styles.title, { color: palette.ink }]}>Quick Action</Text>
          {activeTrip ? (
            <View
              style={{
                backgroundColor: palette.accentSoft,
                borderColor: palette.accent,
                borderWidth: 1,
                borderRadius: 14,
                paddingHorizontal: 12,
                paddingVertical: 9,
                marginBottom: 10,
              }}
            >
              <Text style={{ color: palette.accent, fontSize: 12, fontWeight: '900' }}>
                {activeTrip.emoji} Active Trip: {activeTrip.title}
              </Text>
              <Text style={{ color: palette.sub, fontSize: 10.5, marginTop: 2 }}>
                {activeTrip.startDate ?? ''}
                {activeTrip.endDate ? ` – ${activeTrip.endDate}` : ''} • New memories &amp; bills auto-tag here
              </Text>
            </View>
          ) : null}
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
          </GlassSurface>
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
