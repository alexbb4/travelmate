import * as Notifications from 'expo-notifications';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppLockGate } from '@/components/AppLockGate';
import { AppThemeProvider, useAppTheme } from '@/theme/ThemeProvider';

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { ready, palette, onboardingCompleted } = useAppTheme();
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    if (ready) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    const onOnboarding = segments[0] === 'onboarding';
    if (!onboardingCompleted && !onOnboarding) {
      router.replace('/onboarding');
    }
  }, [ready, onboardingCompleted, segments, router]);

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as
        | { targetType?: string; targetId?: string }
        | undefined;
      if (!data?.targetId) return;
      if (data.targetType === 'scrapbook') {
        router.push({ pathname: '/scrapbook/[id]', params: { id: data.targetId } });
      } else if (data.targetType === 'settlement') {
        router.push({ pathname: '/trip/[id]/settle', params: { id: data.targetId } });
      }
    });
    return () => sub.remove();
  }, [router]);

  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: palette.bg,
        }}
      >
        <ActivityIndicator size="large" color={palette.accent} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={palette.statusBarStyle} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: palette.bg },
        }}
      >
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="trip/create" />
        <Stack.Screen name="trip/[id]/settle" />
        <Stack.Screen name="trip/[id]/receipt" />
        <Stack.Screen name="trip/[id]/palette" />
        <Stack.Screen name="expense/add" />
        <Stack.Screen name="scrapbook/[id]" />
        <Stack.Screen name="scrapbook/view/[id]" />
        <Stack.Screen name="scrapbook/postcard" />
        <Stack.Screen name="reminder" />
        <Stack.Screen name="share" />
        <Stack.Screen name="stats" />
        <Stack.Screen name="hidden" />
        <Stack.Screen name="passport" />
        <Stack.Screen name="capsules" />
        <Stack.Screen name="wall" />
        <Stack.Screen name="badges" />
        <Stack.Screen name="reel" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppThemeProvider>
          <AppLockGate>
            <RootNavigator />
          </AppLockGate>
        </AppThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
