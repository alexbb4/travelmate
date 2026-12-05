import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import {
  exportAllDatabaseRecords,
  restoreAllDatabaseRecords,
} from '@/db/repository';
import { parseBackupPayload, serializeBackupPayload } from '@/domain/backup';
import {
  parseScrapbookMediaList,
  serializeScrapbookMediaList,
} from '@/domain/scrapbookMedia';
import { restorePortableImageUri, toPortableImageUri } from './media';

/** Exports all Travelmate data, multi-photo albums, receipts, and voice clips as a JSON backup. */
export async function exportBackupFile(): Promise<{
  filename: string;
  summary: string;
}> {
  const data = await exportAllDatabaseRecords();

  const portableScrapbook = await Promise.all(
    data.scrapbookEntries.map(async (entry) => {
      const photos = parseScrapbookMediaList(entry);
      const portablePhotos = await Promise.all(
        photos.map(async (p) => ({
          ...p,
          uri: await toPortableImageUri(p.uri),
        }))
      );
      const packed = serializeScrapbookMediaList(portablePhotos);
      return {
        ...entry,
        imageUri: packed.imageUri,
        markupsJson: packed.markupsJson,
        mediaJson: packed.mediaJson,
        audioUri: entry.audioUri ? await toPortableImageUri(entry.audioUri) : null,
      };
    })
  );

  const portableExpenses = await Promise.all(
    data.expenses.map(async (exp) => ({
      ...exp,
      receiptUri: exp.receiptUri ? await toPortableImageUri(exp.receiptUri) : null,
    }))
  );

  const json = serializeBackupPayload({
    ...data,
    scrapbookEntries: portableScrapbook,
    expenses: portableExpenses,
  });

  const dateTag = new Date().toISOString().slice(0, 10);
  const filename = `travelmate-backup-${dateTag}.json`;
  const summary = `${data.trips.length} trips • ${data.expenses.length} bills • ${data.scrapbookEntries.length} snaps`;

  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { filename, summary };
  }

  const file = new File(Paths.cache, filename);
  file.create({ intermediates: true, overwrite: true });
  await file.write(json);

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      dialogTitle: 'Save Travelmate Backup',
    });
  }

  return { filename, summary };
}

/** Picks a .json backup file, validates it, and restores all records in a transaction. */
export async function importBackupFile(): Promise<{
  cancelled: boolean;
  summary?: string;
}> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (picked.canceled || !picked.assets?.[0]) {
    return { cancelled: true };
  }

  const asset = picked.assets[0];
  let rawText = '';

  if (Platform.OS === 'web') {
    if (asset.file) {
      rawText = await asset.file.text();
    } else if (asset.uri) {
      const res = await fetch(asset.uri);
      rawText = await res.text();
    }
  } else {
    const f = new File(asset.uri);
    rawText = await f.text();
  }

  if (!rawText.trim()) {
    throw new Error('Selected backup file is empty.');
  }

  const payload = parseBackupPayload(rawText);

  const restoredScrapbook = await Promise.all(
    payload.scrapbookEntries.map(async (sc) => {
      const photos = parseScrapbookMediaList(sc);
      const restoredPhotos = await Promise.all(
        photos.map(async (p) => ({
          ...p,
          uri: await restorePortableImageUri(p.uri, 'scrapbook'),
        }))
      );
      const packed = serializeScrapbookMediaList(restoredPhotos);
      return {
        ...sc,
        imageUri: packed.imageUri,
        markupsJson: packed.markupsJson,
        mediaJson: packed.mediaJson,
        audioUri: sc.audioUri
          ? await restorePortableImageUri(sc.audioUri, 'voice')
          : null,
      };
    })
  );

  const restoredExpenses = await Promise.all(
    payload.expenses.map(async (exp) => ({
      ...exp,
      receiptUri: exp.receiptUri
        ? await restorePortableImageUri(exp.receiptUri, 'receipts')
        : null,
    }))
  );

  await restoreAllDatabaseRecords({
    ...payload,
    scrapbookEntries: restoredScrapbook,
    expenses: restoredExpenses,
  });

  return {
    cancelled: false,
    summary: `Restored ${payload.trips.length} trips, ${payload.expenses.length} bills, and ${payload.scrapbookEntries.length} snaps.`,
  };
}
