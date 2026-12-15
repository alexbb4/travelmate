import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useAppTheme } from '@/theme/ThemeProvider';

export function LiquidBackdrop() {
  const { palette, themeSpec } = useAppTheme();

  if (!themeSpec.surface.useBlur) {
    return null;
  }

  const isDark = palette.mode === 'dark';

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 400 844" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="ambientCanvas" x1="0" y1="0" x2="0" y2="1">
            <Stop
              offset="0"
              stopColor={isDark ? '#09111E' : '#E3EEF9'}
              stopOpacity="1"
            />
            <Stop
              offset="0.52"
              stopColor={isDark ? '#070C15' : '#EEF4FA'}
              stopOpacity="1"
            />
            <Stop
              offset="1"
              stopColor={isDark ? '#0B1220' : '#F6F8FB'}
              stopOpacity="1"
            />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="400" height="844" fill="url(#ambientCanvas)" />
      </Svg>
    </View>
  );
}
