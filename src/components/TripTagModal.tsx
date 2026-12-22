import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { GlassSurface } from '@/components/GlassSurface';
import type { Trip } from '@/db/repository';
import { useAppTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

interface TripTagModalProps {
  visible: boolean;
  trips: Trip[];
  selectedTripId: string | null;
  entryTitle?: string;
  onSelect: (tripId: string | null) => void | Promise<void>;
  onClose: () => void;
}

/** Shared single-select Trip Picker modal used by Memories and Markup Studio. */
export function TripTagModal({
  visible,
  trips,
  selectedTripId,
  entryTitle,
  onSelect,
  onClose,
}: TripTagModalProps) {
  const { palette } = useAppTheme();

  if (!visible) return null;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={[
          styles.backdrop,
          { backgroundColor: palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)' },
        ]}
        onPress={onClose}
      >
        <Pressable onPress={(e) => e.stopPropagation()}>
          <GlassSurface variant="modal" borderRadius={22} style={styles.card}>
          <View style={styles.header}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.title, { color: palette.ink }]} numberOfLines={1}>
                Link to Trip
              </Text>
              {entryTitle ? (
                <Text style={[styles.sub, { color: palette.sub }]} numberOfLines={1}>
                  {entryTitle}
                </Text>
              ) : null}
            </View>
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: palette.tile }]}
            >
              <Text style={[styles.closeText, { color: palette.ink }]}>✕</Text>
            </Pressable>
          </View>

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            <Pressable
              onPress={() => onSelect(null)}
              style={[
                styles.optRow,
                {
                  backgroundColor:
                    selectedTripId === null ? palette.accentSoft : palette.tile,
                  borderColor:
                    selectedTripId === null ? palette.accent : 'transparent',
                },
              ]}
            >
              <Text style={[styles.optText, { color: palette.ink }]}>
                ☕ Everyday (No Trip)
              </Text>
              {selectedTripId === null ? (
                <Text style={[styles.checkText, { color: palette.accent }]}>✓</Text>
              ) : null}
            </Pressable>

            {trips.length === 0 ? (
              <Text style={[styles.emptyHint, { color: palette.muted }]}>
                No trips yet. Create a trip in the Trips tab first.
              </Text>
            ) : (
              trips.map((t) => {
                const active = selectedTripId === t.id;
                return (
                  <Pressable
                    key={t.id}
                    onPress={() => onSelect(t.id)}
                    style={[
                      styles.optRow,
                      {
                        backgroundColor: active ? palette.accentSoft : palette.tile,
                        borderColor: active ? palette.accent : 'transparent',
                      },
                    ]}
                  >
                    <Text
                      style={[styles.optText, { color: palette.ink, flex: 1 }]}
                      numberOfLines={1}
                    >
                      {t.emoji} {t.title}
                    </Text>
                    {active ? (
                      <Text style={[styles.checkText, { color: palette.accent }]}>✓</Text>
                    ) : null}
                  </Pressable>
                );
              })
            )}
          </ScrollView>
          </GlassSurface>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: { fontSize: 16, fontWeight: '800' },
  sub: { fontSize: 12, marginTop: 2 },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { fontSize: 12, fontWeight: '800' },
  list: { maxHeight: 300 },
  optRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    marginBottom: 8,
    gap: 8,
  },
  optText: { fontSize: 13, fontWeight: '800' },
  checkText: { fontSize: 14, fontWeight: '900' },
  emptyHint: { fontSize: 12, textAlign: 'center', paddingVertical: 14 },
});
