import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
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

const COPY_CHUNK_BYTES = 512 * 1024;

function encodeUtf8(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const utf8 = unescape(encodeURIComponent(str));
  const out = new Uint8Array(utf8.length);
  for (let i = 0; i < utf8.length; i += 1) {
    out[i] = utf8.charCodeAt(i);
  }
  return out;
}

async function copyFileInChunks(source: File, target: File): Promise<void> {
  const srcHandle = source.open(FileMode.ReadOnly);
  const dstHandle = target.open(FileMode.WriteOnly);
  try {
    while (true) {
      const chunk = await srcHandle.readBytes(COPY_CHUNK_BYTES);
      if (!chunk || chunk.byteLength === 0) break;
      await dstHandle.writeBytes(chunk);
    }
  } finally {
    srcHandle.close();
    dstHandle.close();
  }
}

async function buildPortableScrapbookEntry(
  entry: Awaited<ReturnType<typeof exportAllDatabaseRecords>>['scrapbookEntries'][number]
) {
  const photos = parseScrapbookMediaList(entry);
  const portablePhotos = [];
  for (const p of photos) {
    portablePhotos.push({
      ...p,
      uri: await toPortableImageUri(p.uri),
    });
  }
  const packed = serializeScrapbookMediaList(portablePhotos);
  // Avoid duplicating photo #1's base64 string in both imageUri and mediaJson.
  const dedupedImageUri = packed.mediaJson ? '' : packed.imageUri;
  return {
    ...entry,
    imageUri: dedupedImageUri,
    markupsJson: packed.markupsJson,
    mediaJson: packed.mediaJson,
    audioUri: entry.audioUri ? await toPortableImageUri(entry.audioUri) : null,
  };
}

/**
 * Exports 100% of Travelmate data (trips, snaps with all photos & voice clips,
 * bills & receipts, people, reminders, packing, itinerary, docs, everyday details).
 * Uses sequential streaming FileHandle writes on native to keep peak RAM near ~1 photo.
 */
export async function exportBackupFile(options?: {
  mode?: 'folder' | 'share';
}): Promise<{
  cancelled?: boolean;
  filename: string;
  summary: string;
  locationLabel?: string;
}> {
  const data = await exportAllDatabaseRecords();
  const exportedAt = new Date().toISOString();
  const dateTag = exportedAt.slice(0, 10);
  const filename = `travelmate-backup-${dateTag}.json`;
  const summary = `${data.trips.length} trips • ${data.expenses.length} bills • ${data.scrapbookEntries.length} snaps`;

  const writeHeader = () => {
    const parts = [
      `{"version":1,"appName":"Travelmate","exportedAt":${JSON.stringify(exportedAt)}`,
      `,"appSettings":${JSON.stringify(data.appSettings)}`,
      `,"people":${JSON.stringify(data.people)}`,
      `,"trips":${JSON.stringify(data.trips)}`,
      `,"tripMembers":${JSON.stringify(data.tripMembers)}`,
      `,"expenseSplits":${JSON.stringify(data.expenseSplits)}`,
      `,"settlements":${JSON.stringify(data.settlements)}`,
      `,"reminders":${JSON.stringify(data.reminders)}`,
    ];
    if (data.tripPackingItems) {
      parts.push(`,"tripPackingItems":${JSON.stringify(data.tripPackingItems)}`);
    }
    if (data.tripItineraryItems) {
      parts.push(`,"tripItineraryItems":${JSON.stringify(data.tripItineraryItems)}`);
    }
    if (data.tripDocs) {
      parts.push(`,"tripDocs":${JSON.stringify(data.tripDocs)}`);
    }
    return parts.join('');
  };

  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const blobParts: string[] = [writeHeader(), ',"scrapbookEntries":['];
    for (let i = 0; i < data.scrapbookEntries.length; i += 1) {
      if (i > 0) blobParts.push(',');
      const portable = await buildPortableScrapbookEntry(data.scrapbookEntries[i]);
      blobParts.push(JSON.stringify(portable));
    }
    blobParts.push('],"expenses":[');
    for (let i = 0; i < data.expenses.length; i += 1) {
      if (i > 0) blobParts.push(',');
      const exp = data.expenses[i];
      const portableExp = {
        ...exp,
        receiptUri: exp.receiptUri ? await toPortableImageUri(exp.receiptUri) : null,
      };
      blobParts.push(JSON.stringify(portableExp));
    }
    blobParts.push(']}');

    const blob = new Blob(blobParts, { type: 'application/json' });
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

  // Always stream to a persistent in-app copy for low RAM & one-tap restore.
  const localDir = getLocalBackupsDir();
  localDir.create({ intermediates: true, idempotent: true });
  const localFile = new File(localDir, filename);
  localFile.create({ intermediates: true, overwrite: true });

  const handle = localFile.open(FileMode.WriteOnly);
  try {
    await handle.writeBytes(encodeUtf8(`${writeHeader()},"scrapbookEntries":[`));
    for (let i = 0; i < data.scrapbookEntries.length; i += 1) {
      const prefix = i > 0 ? ',' : '';
      const portable = await buildPortableScrapbookEntry(data.scrapbookEntries[i]);
      await handle.writeBytes(encodeUtf8(`${prefix}${JSON.stringify(portable)}`));
    }
    await handle.writeBytes(encodeUtf8('],"expenses":['));
    for (let i = 0; i < data.expenses.length; i += 1) {
      const prefix = i > 0 ? ',' : '';
      const exp = data.expenses[i];
      const portableExp = {
        ...exp,
        receiptUri: exp.receiptUri ? await toPortableImageUri(exp.receiptUri) : null,
      };
      await handle.writeBytes(encodeUtf8(`${prefix}${JSON.stringify(portableExp)}`));
    }
    await handle.writeBytes(encodeUtf8(']}'));
  } finally {
    handle.close();
  }

  const mode = options?.mode ?? 'share';

  if (mode === 'folder' && Platform.OS === 'android') {
    try {
      const pickedDir = await Directory.pickDirectoryAsync();
      const target = pickedDir.createFile(filename, 'application/json');
      await copyFileInChunks(localFile, target);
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

  const restoredScrapbook = [];
  for (const sc of payload.scrapbookEntries) {
    const photos = parseScrapbookMediaList(sc);
    const restoredPhotos = [];
    for (const p of photos) {
      restoredPhotos.push({
        ...p,
        uri: await restorePortableImageUri(p.uri, 'scrapbook'),
      });
    }
    const packed = serializeScrapbookMediaList(restoredPhotos);
    restoredScrapbook.push({
      ...sc,
      imageUri: packed.imageUri,
      markupsJson: packed.markupsJson,
      mediaJson: packed.mediaJson,
      audioUri: sc.audioUri
        ? await restorePortableImageUri(sc.audioUri, 'voice')
        : null,
    });
  }

  const restoredExpenses = [];
  for (const exp of payload.expenses) {
    restoredExpenses.push({
      ...exp,
      receiptUri: exp.receiptUri
        ? await restorePortableImageUri(exp.receiptUri, 'receipts')
        : null,
    });
  }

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
