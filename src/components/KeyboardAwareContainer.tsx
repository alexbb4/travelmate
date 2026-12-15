import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

/**
 * Shared keyboard-avoiding wrapper for screens and modals across Android and iOS.
 * Uses `padding` behavior on both platforms alongside `softwareKeyboardLayoutMode: "resize"`.
 */
export function KeyboardAwareContainer({
  children,
  style,
  offset = 0,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  offset?: number;
}) {
  return (
    <KeyboardAvoidingView
      style={[styles.flex, style]}
      behavior="padding"
      keyboardVerticalOffset={Platform.OS === 'ios' ? offset : offset + 12}
    >
      {children}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
