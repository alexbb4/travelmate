import { Tabs, useRouter } from 'expo-router';
import React, { useState } from 'react';

import { AppLoadingOverlay } from '@/components/AppLoader';
import { ConfirmDialog, type ConfirmDialogState } from '@/components/ConfirmDialog';
import { FloatingDock } from '@/components/FloatingDock';
import { QuickAddSheet } from '@/components/QuickAddSheet';
import { createScrapbookEntry, getAppSettings, listTrips, type Trip } from '@/db/repository';
import {
  appendPhotosToMediaList,
  serializeScrapbookMediaList,
} from '@/domain/scrapbookMedia';
import { findActiveTripForDate } from '@/domain/tripInsights';
import {
  pickImageFromCamera,
  pickMultipleImagesFromGallery,
} from '@/services/media';

export default function TabLayout() {
  const router = useRouter();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [activeTrip, setActiveTrip] = useState<Trip | null>(null);
  const [savingSnap, setSavingSnap] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const openQuickSheet = async () => {
    setSheetOpen(true);
    const trips = await listTrips();
    setActiveTrip(findActiveTripForDate(trips));
  };

  const handleCapture = async (source: 'camera' | 'gallery') => {
    try {
      let uris: string[] = [];
      if (source === 'camera') {
        const settings = await getAppSettings();
        const u = await pickImageFromCamera(settings.autoSaveGallery);
        if (u) uris = [u];
      } else {
        uris = await pickMultipleImagesFromGallery(10);
      }
      if (uris.length === 0) return;
      setSavingSnap(true);
      const trips = await listTrips();
      const matchedTrip = findActiveTripForDate(trips);
      const packed = serializeScrapbookMediaList(
        appendPhotosToMediaList([], uris, (i) => (i === 0 ? 'cover' : `ph_${Date.now()}_${i}`))
      );
      const entry = await createScrapbookEntry({
        tripId: matchedTrip?.id ?? null,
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
    } finally {
      setSavingSnap(false);
    }
  };

  const handleQuickExpense = async () => {
    const trips = await listTrips();
    if (trips.length === 0) {
      router.push('/trip/create');
      return;
    }
    const matchedTrip = findActiveTripForDate(trips);
    router.push({ pathname: '/expense/add', params: { tripId: (matchedTrip ?? trips[0]).id } });
  };

  return (
    <>
      <Tabs
        screenOptions={{ headerShown: false }}
        tabBar={(props) => (
          <FloatingDock {...props} onPressQuickAdd={openQuickSheet} />
        )}
      >
        <Tabs.Screen name="index" options={{ title: 'Scrapbook' }} />
        <Tabs.Screen name="trips" options={{ title: 'Trips' }} />
        <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
      </Tabs>

      <QuickAddSheet
        visible={sheetOpen}
        activeTrip={activeTrip}
        onClose={() => setSheetOpen(false)}
        onSnapPhoto={() => handleCapture('camera')}
        onPickGallery={() => handleCapture('gallery')}
        onAddExpense={handleQuickExpense}
        onNewTrip={() => router.push('/trip/create')}
      />

      <AppLoadingOverlay visible={savingSnap} label="Saving snap..." sublabel="Preparing your memory" />
      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </>
  );
}
