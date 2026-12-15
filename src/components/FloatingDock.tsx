import type { Tabs } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { GlassSurface } from '@/components/GlassSurface';
import { useAppTheme } from '@/theme/ThemeProvider';
import { useResponsive } from '@/theme/responsive';

type TabBarFn = Extract<
  NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>,
  (...args: never[]) => unknown
>;
type BottomTabBarProps = Parameters<TabBarFn>[0];

interface FloatingDockProps extends BottomTabBarProps {
  onPressQuickAdd: () => void;
}

const TAB_LABELS: Record<string, string> = {
  index: 'Memories',
  trips: 'Trips',
  settings: 'Settings',
};

function TabVectorIcon({
  name,
  color,
  cutoutColor,
  focused,
}: {
  name: string;
  color: string;
  cutoutColor: string;
  focused: boolean;
}) {
  if (name === 'index') {
    if (focused) {
      return (
        <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
          <Rect x={3} y={4} width={18} height={16} rx={3.5} fill={color} />
          <Circle cx={8.5} cy={9.5} r={1.7} fill={cutoutColor} />
          <Path
            d="M4.5 18L10 12.5L13.8 16L16.5 13.3L19.5 18H4.5Z"
            fill={cutoutColor}
          />
        </Svg>
      );
    }
    return (
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
        <Rect x={3} y={4} width={18} height={16} rx={3.5} stroke={color} strokeWidth={1.6} />
        <Circle cx={9} cy={10} r={1.6} fill={color} />
        <Path
          d="M4.5 17.5L10 12.5L14 16L16.5 13.5L19.5 17.5"
          stroke={color}
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  if (name === 'trips') {
    return (
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
        <Rect
          x={4}
          y={7}
          width={16}
          height={13}
          rx={3}
          stroke={color}
          strokeWidth={focused ? 2 : 1.6}
          fill={focused ? color : 'none'}
          fillOpacity={focused ? 0.2 : 0}
        />
        <Path
          d="M9 7V5.5C9 4.67 9.67 4 10.5 4H13.5C14.33 4 15 4.67 15 5.5V7"
          stroke={color}
          strokeWidth={1.7}
        />
        <Path d="M12 7V20" stroke={color} strokeWidth={1.5} />
      </Svg>
    );
  }
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={3.2} stroke={color} strokeWidth={focused ? 2.1 : 1.6} />
      <Path
        d="M12 3.5V5.5M12 18.5V20.5M4.5 12H6.5M17.5 12H19.5M6.3 6.3L7.7 7.7M16.3 16.3L17.7 17.7M17.7 6.3L16.3 7.7M7.7 16.3L6.3 17.7"
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function FloatingDock({
  state,
  emitter,
  navigateToTab,
  onPressQuickAdd,
}: FloatingDockProps) {
  const { palette, themeSpec } = useAppTheme();
  const { isCompactPhone, dockMaxWidth, horizontalPadding } = useResponsive();
  const insets = useSafeAreaInsets();
  const isFloatingOverlay = themeSpec.chrome.dockMode === 'floating-overlay';
  const isShutter = themeSpec.chrome.shutterFab;

  return (
    <View
      pointerEvents={isFloatingOverlay ? 'box-none' : 'auto'}
      style={[
        styles.outer,
        isFloatingOverlay && styles.outerFloating,
        {
          paddingBottom: Math.max(14, insets.bottom + 8),
          paddingHorizontal: horizontalPadding,
          backgroundColor: isFloatingOverlay ? 'transparent' : palette.bg,
        },
      ]}
    >
      <View
        pointerEvents={isFloatingOverlay ? 'box-none' : 'auto'}
        style={[styles.wrapper, { maxWidth: dockMaxWidth }]}
      >
        <GlassSurface
          variant="dock"
          borderRadius={themeSpec.surface.radii.dock}
          style={styles.dockPill}
        >
          {state.routes.map((route, idx) => {
            const label = TAB_LABELS[route.name] ?? route.name;
            const focused = state.index === idx;
            const iconColor = isFloatingOverlay ? palette.ink : palette.dockInk;

            const onPress = () => {
              const event = emitter.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !event.defaultPrevented) {
                navigateToTab(route.key);
              }
            };

            return (
              <Pressable
                key={route.key}
                onPress={onPress}
                accessibilityRole="button"
                accessibilityState={focused ? { selected: true } : {}}
                style={[
                  styles.tabBtn,
                  isCompactPhone && { paddingHorizontal: 10, paddingVertical: 5 },
                  focused &&
                    isFloatingOverlay && [
                      styles.tabBtnActive,
                      {
                        backgroundColor:
                          palette.mode === 'dark'
                            ? 'rgba(255, 255, 255, 0.16)'
                            : 'rgba(255, 255, 255, 0.88)',
                      },
                    ],
                  { opacity: focused ? 1 : 0.62 },
                ]}
              >
                <TabVectorIcon
                  name={route.name}
                  color={iconColor}
                  cutoutColor={palette.mode === 'dark' ? '#0A0C10' : '#FFFFFF'}
                  focused={focused}
                />
                <Text
                  style={[
                    styles.tabLabel,
                    { color: iconColor, fontWeight: focused ? '700' : '500' },
                  ]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </GlassSurface>

        <Pressable
          onPress={onPressQuickAdd}
          accessibilityLabel="Quick Add"
          style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
        >
          {isShutter ? (
            <View
              style={[
                styles.shutterRing,
                isCompactPhone && { width: 50, height: 50, borderRadius: 25 },
                { borderColor: palette.shutterRing },
              ]}
            >
              <View
                style={[
                  styles.shutterDisc,
                  { backgroundColor: palette.shutterBg },
                ]}
              >
                <Text style={[styles.fabPlus, { color: palette.shutterInk }]}>+</Text>
              </View>
            </View>
          ) : (
            <View
              style={[
                styles.shutterDisc,
                styles.fabShadow,
                {
                  width: isCompactPhone ? 50 : 54,
                  height: isCompactPhone ? 50 : 54,
                  borderRadius: isCompactPhone ? 25 : 27,
                  backgroundColor: palette.shutterBg,
                },
              ]}
            >
              <Text style={[styles.fabPlus, { color: palette.shutterInk }]}>+</Text>
            </View>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    paddingTop: 6,
    alignItems: 'center',
  },
  outerFloating: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 50,
  },
  wrapper: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  dockPill: {
    flex: 1,
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 6,
    paddingVertical: 5,
  },
  tabBtn: {
    flex: 1,
    height: '100%',
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  tabBtnActive: {
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  fabShadow: {
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  tabLabel: {
    fontSize: 10.5,
    letterSpacing: 0.1,
  },
  shutterRing: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    padding: 3,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  shutterDisc: {
    width: '100%',
    height: '100%',
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabPlus: {
    fontSize: 26,
    fontWeight: '400',
    lineHeight: 28,
  },
});
