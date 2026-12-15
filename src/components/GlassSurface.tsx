import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useAppTheme } from '@/theme/ThemeProvider';

interface GlassSurfaceProps {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  intensity?: number;
  variant?: 'glass' | 'dock' | 'card' | 'modal';
  borderRadius?: number;
}

export function GlassSurface({
  children,
  style,
  intensity,
  variant = 'glass',
  borderRadius,
}: GlassSurfaceProps) {
  const { palette, themeSpec } = useAppTheme();
  const radius = borderRadius ?? themeSpec.surface.radii.control;
  const isLiquid = Boolean(themeSpec.surface.liquidGlass);

  if (!themeSpec.surface.useBlur) {
    return (
      <View
        style={[
          styles.base,
          {
            borderRadius: radius,
            backgroundColor: variant === 'dock' ? palette.dock : palette.card,
            borderColor: palette.border,
          },
          style,
        ]}
      >
        {children}
      </View>
    );
  }

  const surfaceBg =
    variant === 'modal'
      ? palette.mode === 'dark'
        ? 'rgba(15, 23, 42, 0.96)'
        : 'rgba(255, 255, 255, 0.96)'
      : variant === 'dock'
        ? palette.dock
        : palette.glass;

  const surfaceBorder =
    variant === 'modal'
      ? palette.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.22)'
        : 'rgba(255, 255, 255, 1.0)'
      : palette.glassBorder;

  if (Platform.OS === 'ios' && isLiquid && isLiquidGlassAvailable()) {
    return (
      <GlassView
        glassEffectStyle="clear"
        tintColor={surfaceBg}
        style={[
          styles.base,
          {
            borderRadius: radius,
            borderColor: surfaceBorder,
          },
          style,
        ]}
      >
        {children}
      </GlassView>
    );
  }

  if (Platform.OS === 'web') {
    const isDark = palette.mode === 'dark';
    const isDock = variant === 'dock';
    const webGlassStyle = {
      backdropFilter: isDark
        ? `blur(${isDock ? 26 : 18}px) saturate(185%) brightness(1.06)`
        : `blur(${isDock ? 26 : 14}px) saturate(190%)`,
      WebkitBackdropFilter: isDark
        ? `blur(${isDock ? 26 : 18}px) saturate(185%) brightness(1.06)`
        : `blur(${isDock ? 26 : 14}px) saturate(190%)`,
      backgroundImage: isLiquid
        ? isDark
          ? 'linear-gradient(135deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0.02) 45%, rgba(255, 255, 255, 0.08) 100%)'
          : 'linear-gradient(135deg, rgba(255, 255, 255, 0.24) 0%, rgba(255, 255, 255, 0.02) 45%, rgba(255, 255, 255, 0.14) 100%)'
        : undefined,
      boxShadow: isDark
        ? 'inset 0 1px 0 rgba(255, 255, 255, 0.45), inset 0 -1px 0 rgba(255, 255, 255, 0.10), 0 12px 32px rgba(0, 0, 0, 0.50)'
        : 'inset 0 2px 2px rgba(255, 255, 255, 0.96), inset 0 -1px 1px rgba(15, 23, 42, 0.08), 0 10px 28px rgba(15, 23, 42, 0.10)',
    } as unknown as ViewStyle;

    return (
      <View
        style={[
          styles.base,
          {
            borderRadius: radius,
            backgroundColor: surfaceBg,
            borderColor: surfaceBorder,
          },
          webGlassStyle,
          style,
        ]}
      >
        {children}
      </View>
    );
  }

  const resolvedIntensity =
    variant === 'dock'
      ? Math.max(72, (intensity ?? themeSpec.surface.blurIntensity) + 32)
      : (intensity ?? themeSpec.surface.blurIntensity);

  return (
    <BlurView
      intensity={resolvedIntensity}
      tint={
        palette.mode === 'dark'
          ? 'systemUltraThinMaterialDark'
          : 'systemUltraThinMaterialLight'
      }
      experimentalBlurMethod="dimezisBlurView"
      style={[
        styles.base,
        {
          borderRadius: radius,
          backgroundColor: surfaceBg,
          borderColor: surfaceBorder,
        },
        variant === 'modal' && styles.modalElevation,
        style,
      ]}
    >
      {children}
    </BlurView>
  );
}

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
    borderWidth: 1,
  },
  modalElevation: {
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
  },
});
