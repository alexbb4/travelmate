import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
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

export interface SavedLocalBackup {
  name: string;
  uri: string;
  size: number;
  modifiedAt: number;
}

function getLocalBackupsDir(): Directory {
  return new Directory(Paths.document, 'backups');
}

function friendlyFolderLabel(dirUri: string): string {
  try {
    const decoded = decodeURIComponent(dirUri);
    const afterColon = decoded.includes(':') ? decoded.split(':').pop() ?? decoded : decoded;
    const cleaned = afterColon.replace(/^\/+/, '').replace(/\/+$/, '');
    return cleaned || 'Selected folder';
  } catch {
    return 'Selected folder';
  }
}

/** Lists backups saved inside Travelmate's persistent Documents/backups folder. */
export function listSavedLocalBackups(): SavedLocalBackup[] {
  if (Platform.OS === 'web') return [];
  try {
    const dir = getLocalBackupsDir();
    if (!dir.exists) return [];
    const items = dir.list();
    return items
      .filter((item): item is File => item instanceof File && item.name.endsWith('.json'))
      .map((f) => ({
        name: f.name,
        uri: f.uri,
        size: f.size ?? 0,
        modifiedAt: f.modificationTime ?? 0,
      }))
      .sort((a, b) => b.modifiedAt - a.modifiedAt);
  } catch {
    return [];
  }
}

/** Exports all Travelmate data, multi-photo albums, receipts, and voice clips as a JSON backup. */
export async function exportBackupFile(options?: {
  mode?: 'folder' | 'share';
}): Promise<{
  cancelled?: boolean;
  filename: string;
  summary: string;
  locationLabel?: string;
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
    return { filename, summary, locationLabel: 'Downloads folder' };
  }

  // Always keep a persistent in-app copy for one-tap restore.
  const localDir = getLocalBackupsDir();
  localDir.create({ intermediates: true, idempotent: true });
  const localFile = new File(localDir, filename);
  localFile.create({ intermediates: true, overwrite: true });
  await localFile.write(json);

  const mode = options?.mode ?? 'share';

  if (mode === 'folder' && Platform.OS === 'android') {
    try {
      const pickedDir = await Directory.pickDirectoryAsync();
      const target = pickedDir.createFile(filename, 'application/json');
      await target.write(json);
      return {
        filename,
        summary,
        locationLabel: friendlyFolderLabel(pickedDir.uri),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('cancel')) {
        return {
          cancelled: true,
          filename,
          summary,
          locationLabel: 'Saved inside Travelmate Backups',
        };
      }
      // Fall back to the share sheet if the chosen directory refuses writes.
    }
  }

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(localFile.uri, {
      mimeType: 'application/json',
      dialogTitle: 'Save Travelmate Backup',
    });
  }

  return {
    filename,
    summary,
    locationLabel: 'Also saved inside Travelmate Backups',
  };
}

async function restoreBackupFromText(rawText: string): Promise<string> {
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

  return `Restored ${payload.trips.length} trips, ${payload.expenses.length} bills, and ${payload.scrapbookEntries.length} snaps.`;
}

/** Restores directly from a saved in-app backup URI without opening the file picker. */
export async function restoreBackupFromUri(uri: string): Promise<{ summary: string }> {
  const f = new File(uri);
  const rawText = await f.text();
  const summary = await restoreBackupFromText(rawText);
  return { summary };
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

  const summary = await restoreBackupFromText(rawText);
  return { cancelled: false, summary };
}
