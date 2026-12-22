import { useRouter, type Href } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { GlassSurface } from '@/components/GlassSurface';
import { useAppTheme } from '@/theme/ThemeProvider';

interface BackButtonProps {
  onPress?: () => void;
  fallbackHref?: Href;
  size?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function BackButton({
  onPress,
  fallbackHref = '/(tabs)' as Href,
  size = 38,
  style,
  accessibilityLabel = 'Back',
}: BackButtonProps) {
  const { palette } = useAppTheme();
  const router = useRouter();

  const handlePress = () => {
    if (router.canGoBack()) {
      if (onPress) {
        onPress();
      } else {
        router.back();
      }
      return;
    }
    router.replace(fallbackHref);
  };

  return (
    <Pressable
      onPress={handlePress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [{ opacity: pressed ? 0.72 : 1 }, style]}
    >
      <GlassSurface
        borderRadius={999}
        style={[
          styles.circle,
          { width: size, height: size },
        ]}
      >
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
          <Path
            d="M15 18L9 12L15 6"
            stroke={palette.ink}
            strokeWidth={2.3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </GlassSurface>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
