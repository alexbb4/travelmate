import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { GlassSurface } from '@/components/GlassSurface';
import { useAppTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  hideCancel?: boolean;
  onConfirm?: () => void | Promise<void>;
}

interface ConfirmDialogProps {
  dialog: ConfirmDialogState | null;
  onClose: () => void;
}

/** Cross-platform themed confirmation/notice modal (works identically on Android, iOS, and Web). */
export function ConfirmDialog({ dialog, onClose }: ConfirmDialogProps) {
  const { palette } = useAppTheme();

  if (!dialog) return null;

  const handleConfirm = async () => {
    const fn = dialog.onConfirm;
    onClose();
    if (fn) {
      await fn();
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[
          styles.backdrop,
          { backgroundColor: palette.mode === 'light' ? 'rgba(15, 23, 42, 0.48)' : 'rgba(2, 6, 16, 0.72)' },
        ]}
        onPress={onClose}
      >
        <Pressable onPress={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 360 }}>
          <GlassSurface variant="modal" borderRadius={22} style={styles.card}>
            <Text style={[styles.title, { color: palette.ink }]}>{dialog.title}</Text>
            <Text style={[styles.message, { color: palette.sub }]}>{dialog.message}</Text>
            <View style={styles.actions}>
              {!dialog.hideCancel ? (
                <Pressable
                  onPress={onClose}
                  style={[styles.btn, { backgroundColor: palette.tile }]}
                >
                  <Text style={[styles.btnText, { color: palette.ink }]}>
                    {dialog.cancelLabel ?? 'Cancel'}
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={handleConfirm}
                style={[
                  styles.btn,
                  {
                    backgroundColor: dialog.destructive ? palette.danger : palette.accent,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.btnText,
                    { color: dialog.destructive ? '#FFFFFF' : palette.accentInk },
                  ]}
                >
                  {dialog.confirmLabel ?? (dialog.hideCancel ? 'OK' : 'Confirm')}
                </Text>
              </Pressable>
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
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 18,
    gap: 10,
  },
  title: { fontSize: 16, fontWeight: '800' },
  message: { fontSize: 13, lineHeight: 19 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  btn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: RADII.tile,
    alignItems: 'center',
  },
  btnText: { fontSize: 13, fontWeight: '800' },
});
