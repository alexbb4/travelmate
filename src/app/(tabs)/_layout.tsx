import { Tabs, useRouter } from 'expo-router';
import React, { useState } from 'react';

import { ConfirmDialog, type ConfirmDialogState } from '@/components/ConfirmDialog';
import { FloatingDock } from '@/components/FloatingDock';
import { QuickAddSheet } from '@/components/QuickAddSheet';
import { createScrapbookEntry, listTrips } from '@/db/repository';
import {
  appendPhotosToMediaList,
  serializeScrapbookMediaList,
} from '@/domain/scrapbookMedia';
import {
  pickImageFromCamera,
  pickMultipleImagesFromGallery,
} from '@/services/media';

export default function TabLayout() {
  const router = useRouter();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const handleCapture = async (source: 'camera' | 'gallery') => {
    try {
      const uris =
        source === 'camera'
          ? await pickImageFromCamera().then((u) => (u ? [u] : []))
          : await pickMultipleImagesFromGallery(10);
      if (uris.length === 0) return;
      const packed = serializeScrapbookMediaList(
        appendPhotosToMediaList([], uris, (i) => (i === 0 ? 'cover' : `ph_${Date.now()}_${i}`))
      );
      const entry = await createScrapbookEntry({
        imageUri: packed.imageUri,
        markupsJson: packed.markupsJson,
        mediaJson: packed.mediaJson,
        title: uris.length > 1 ? `Photo Set (${uris.length})` : 'New Snap',
      });
      router.push({ pathname: '/scrapbook/[id]', params: { id: entry.id } });
    } catch (err) {
      setConfirmDialog({
        title: 'Photo Error',
        message: err instanceof Error ? err.message : 'Unable to capture photo',
        hideCancel: true,
      });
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

      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </>
  );
}
