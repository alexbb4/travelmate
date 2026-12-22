import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Rect } from 'react-native-svg';

import type { ScrapbookViewMode } from '@/domain/scrapbookTimeline';
import { useAppTheme } from '@/theme/ThemeProvider';

interface ScrapbookViewSwitcherProps {
  mode: ScrapbookViewMode;
  onChange: (next: ScrapbookViewMode) => void;
  variant?: 'compact' | 'segmented';
}

function ModeIcon({ mode, color }: { mode: ScrapbookViewMode; color: string }) {
  if (mode === 'masonry') {
    return (
      <Svg width={16} height={16} viewBox="0 0 16 16" fill="none">
        <Rect x={2} y={2} width={5} height={7} rx={1.5} fill={color} />
        <Rect x={9} y={2} width={5} height={4.5} rx={1.5} fill={color} />
        <Rect x={2} y={10.5} width={5} height={3.5} rx={1.5} fill={color} />
        <Rect x={9} y={8} width={5} height={6} rx={1.5} fill={color} />
      </Svg>
    );
  }
  if (mode === 'timeline') {
    return (
      <Svg width={16} height={16} viewBox="0 0 16 16" fill="none">
        <Line
          x1={3.5}
          y1={2.5}
          x2={3.5}
          y2={13.5}
          stroke={color}
          strokeWidth={1.6}
          strokeLinecap="round"
        />
        <Circle cx={3.5} cy={4.5} r={1.6} fill={color} />
        <Circle cx={3.5} cy={11.5} r={1.6} fill={color} />
        <Rect x={7} y={2.5} width={7} height={4.5} rx={1.5} fill={color} />
        <Rect x={7} y={9} width={7} height={4.5} rx={1.5} fill={color} />
      </Svg>
    );
  }
  if (mode === 'map') {
    return (
      <Svg width={16} height={16} viewBox="0 0 16 16" fill="none">
        <Circle cx={4} cy={4.5} r={2} fill={color} />
        <Circle cx={12} cy={11.5} r={2} fill={color} />
        <Line
          x1={5.6}
          y1={5.8}
          x2={10.4}
          y2={10.2}
          stroke={color}
          strokeWidth={1.7}
          strokeDasharray="2 2"
          strokeLinecap="round"
        />
      </Svg>
    );
  }
  return (
    <Svg width={16} height={16} viewBox="0 0 16 16" fill="none">
      <Rect x={2} y={2} width={3.3} height={3.3} rx={0.9} fill={color} />
      <Rect x={6.35} y={2} width={3.3} height={3.3} rx={0.9} fill={color} />
      <Rect x={10.7} y={2} width={3.3} height={3.3} rx={0.9} fill={color} />
      <Rect x={2} y={6.35} width={3.3} height={3.3} rx={0.9} fill={color} />
      <Rect x={6.35} y={6.35} width={3.3} height={3.3} rx={0.9} fill={color} />
      <Rect x={10.7} y={6.35} width={3.3} height={3.3} rx={0.9} fill={color} />
      <Rect x={2} y={10.7} width={3.3} height={3.3} rx={0.9} fill={color} />
      <Rect x={6.35} y={10.7} width={3.3} height={3.3} rx={0.9} fill={color} />
      <Rect x={10.7} y={10.7} width={3.3} height={3.3} rx={0.9} fill={color} />
    </Svg>
  );
}

const MODES: { id: ScrapbookViewMode; label: string; short: string }[] = [
  { id: 'masonry', label: 'Masonry layout', short: 'Grid' },
  { id: 'timeline', label: 'Timeline', short: 'Timeline' },
  { id: 'grid', label: 'Memory roll', short: 'Roll' },
  { id: 'map', label: 'Map', short: 'Map' },
];

export function ScrapbookViewSwitcher({
  mode,
  onChange,
  variant = 'compact',
}: ScrapbookViewSwitcherProps) {
  const { palette, themeSpec } = useAppTheme();
  const isCleanGlass = Boolean(themeSpec.surface.liquidGlass);
  const isDark = palette.mode === 'dark';

  if (variant === 'segmented') {
    return (
      <View
        style={[
          styles.segBar,
          {
            backgroundColor: isDark
              ? 'rgba(255, 255, 255, 0.08)'
              : 'rgba(15, 23, 42, 0.06)',
            borderColor: isDark
              ? 'rgba(255, 255, 255, 0.14)'
              : 'rgba(255, 255, 255, 0.72)',
          },
        ]}
      >
        {MODES.map((m) => {
          const active = mode === m.id;
          return (
            <Pressable
              key={m.id}
              onPress={() => onChange(m.id)}
              accessibilityRole="button"
              accessibilityLabel={m.label}
              accessibilityState={{ selected: active }}
              style={[
                styles.segBtn,
                active && [
                  styles.segBtnActive,
                  {
                    backgroundColor: isDark
                      ? 'rgba(255, 255, 255, 0.18)'
                      : 'rgba(255, 255, 255, 0.94)',
                  },
                ],
              ]}
            >
              <ModeIcon
                mode={m.id}
                color={active ? (isDark ? '#F8FAFC' : '#0F172A') : palette.sub}
              />
              <Text
                style={[
                  styles.segLabel,
                  {
                    color: active ? (isDark ? '#F8FAFC' : '#0F172A') : palette.sub,
                    fontWeight: active ? '800' : '600',
                  },
                ]}
                numberOfLines={1}
              >
                {m.short}
              </Text>
            </Pressable>
          );
        })}
      </View>
    );
  }

  return (
    <View
      style={[
        styles.pill,
        isCleanGlass
          ? { backgroundColor: 'transparent', borderColor: 'transparent', borderWidth: 0, gap: 4 }
          : { backgroundColor: palette.tile, borderColor: palette.glassBorder },
      ]}
    >
      {MODES.map((m) => {
        const active = mode === m.id;
        return (
          <Pressable
            key={m.id}
            onPress={() => onChange(m.id)}
            accessibilityRole="button"
            accessibilityLabel={m.label}
            accessibilityState={{ selected: active }}
            style={[
              styles.btn,
              !isCleanGlass && active && { backgroundColor: palette.accentSoft },
              isCleanGlass && { opacity: active ? 1 : 0.52 },
            ]}
          >
            <ModeIcon
              mode={m.id}
              color={
                isCleanGlass
                  ? active
                    ? palette.ink
                    : palette.sub
                  : active
                    ? palette.accent
                    : palette.sub
              }
            />
            {active ? (
              <View
                style={[
                  styles.dot,
                  { backgroundColor: isCleanGlass ? palette.accent : palette.accent },
                ]}
              />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 4,
    paddingVertical: 3,
    gap: 2,
  },
  btn: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    position: 'absolute',
    bottom: 2,
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  segBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    padding: 3,
    gap: 2,
  },
  segBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 999,
  },
  segBtnActive: {
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  segLabel: {
    fontSize: 11.5,
    letterSpacing: 0.1,
  },
});
