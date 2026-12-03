import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Rect } from 'react-native-svg';

import type { ScrapbookViewMode } from '@/domain/scrapbookTimeline';
import { useAppTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

interface ScrapbookViewSwitcherProps {
  mode: ScrapbookViewMode;
  onChange: (next: ScrapbookViewMode) => void;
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

const MODES: { id: ScrapbookViewMode; label: string }[] = [
  { id: 'masonry', label: 'Masonry view' },
  { id: 'timeline', label: 'Timeline view' },
  { id: 'grid', label: 'Grid view' },
];

export function ScrapbookViewSwitcher({ mode, onChange }: ScrapbookViewSwitcherProps) {
  const { palette } = useAppTheme();

  return (
    <View
      style={[
        styles.pill,
        { backgroundColor: palette.tile, borderColor: palette.border },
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
              active && { backgroundColor: palette.accent },
            ]}
          >
            <ModeIcon
              mode={m.id}
              color={active ? palette.accentInk : palette.sub}
            />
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
    borderRadius: RADII.pill,
    borderWidth: 1,
    padding: 3,
    gap: 2,
  },
  btn: {
    width: 32,
    height: 28,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
