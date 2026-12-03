import { Tabs, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert } from 'react-native';

import { FloatingDock } from '@/components/FloatingDock';
import { QuickAddSheet } from '@/components/QuickAddSheet';
import { createScrapbookEntry, listTrips } from '@/db/repository';
import { pickImageFromCamera, pickImageFromGallery } from '@/services/media';

export default function TabLayout() {
  const router = useRouter();
  const [sheetOpen, setSheetOpen] = useState(false);

  const handleCapture = async (source: 'camera' | 'gallery') => {
    try {
      const uri =
        source === 'camera'
          ? await pickImageFromCamera()
          : await pickImageFromGallery();
      if (!uri) return;
      const entry = await createScrapbookEntry({
        imageUri: uri,
        title: 'New Snap',
      });
      router.push({ pathname: '/scrapbook/[id]', params: { id: entry.id } });
    } catch (err) {
      Alert.alert(
        'Photo Error',
        err instanceof Error ? err.message : 'Unable to capture photo'
      );
    }
  };

  const handleQuickExpense = async () => {
    const trips = await listTrips();
    if (trips.length === 0) {
      router.push('/trip/create');
      return;
    }
    router.push({ pathname: '/expense/add', params: { tripId: trips[0].id } });
  };

  return (
    <>
      <Tabs
        screenOptions={{ headerShown: false }}
        tabBar={(props) => (
          <FloatingDock {...props} onPressQuickAdd={() => setSheetOpen(true)} />
        )}
      >
        <Tabs.Screen name="index" options={{ title: 'Scrapbook' }} />
        <Tabs.Screen name="trips" options={{ title: 'Trips' }} />
        <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
      </Tabs>

      <QuickAddSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onSnapPhoto={() => handleCapture('camera')}
        onPickGallery={() => handleCapture('gallery')}
        onAddExpense={handleQuickExpense}
        onNewTrip={() => router.push('/trip/create')}
      />
    </>
  );
}
