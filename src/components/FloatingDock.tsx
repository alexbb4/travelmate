import type { Tabs } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/theme/ThemeProvider';
import { useResponsive } from '@/theme/responsive';
import { RADII } from '@/theme/tokens';

type TabBarFn = Extract<
  NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>,
  (...args: never[]) => unknown
>;
type BottomTabBarProps = Parameters<TabBarFn>[0];

interface FloatingDockProps extends BottomTabBarProps {
  onPressQuickAdd: () => void;
}

const TAB_META: Record<string, { icon: string; label: string }> = {
  index: { icon: '📷', label: 'Scrapbook' },
  trips: { icon: '🧳', label: 'Trips' },
  settings: { icon: '⚙️', label: 'Settings' },
};

export function FloatingDock({
  state,
  emitter,
  navigateToTab,
  onPressQuickAdd,
}: FloatingDockProps) {
  const { palette } = useAppTheme();
  const { isCompactPhone, dockMaxWidth, horizontalPadding } = useResponsive();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.outer,
        {
          paddingBottom: Math.max(12, insets.bottom + 8),
          paddingHorizontal: horizontalPadding,
          backgroundColor: palette.bg,
        },
      ]}
    >
      <View style={[styles.wrapper, { maxWidth: dockMaxWidth }]}>
        <View style={[styles.dockPill, { backgroundColor: palette.dock }]}>
          {state.routes.map((route, idx) => {
            const meta = TAB_META[route.name] ?? { icon: '•', label: route.name };
            const focused = state.index === idx;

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
                  isCompactPhone && { paddingHorizontal: 11, paddingVertical: 8 },
                  focused && { backgroundColor: palette.accent },
                ]}
              >
                <Text style={styles.tabIcon}>{meta.icon}</Text>
                {focused ? (
                  <Text style={[styles.tabLabel, { color: palette.accentInk }]} numberOfLines={1}>
                    {meta.label}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={onPressQuickAdd}
          accessibilityLabel="Quick Add"
          style={({ pressed }) => [
            styles.fab,
            isCompactPhone && { width: 46, height: 46, borderRadius: 23 },
            {
              backgroundColor: palette.warm,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Text style={styles.fabPlus}>+</Text>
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
  wrapper: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dockPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: RADII.pill,
    padding: 6,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADII.pill,
  },
  tabIcon: {
    fontSize: 15,
  },
  tabLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  fab: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  fabPlus: {
    color: '#141413',
    fontSize: 26,
    fontWeight: '700',
    lineHeight: 28,
  },
});
