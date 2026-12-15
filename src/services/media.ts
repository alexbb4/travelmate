import { Directory, File, Paths } from 'expo-file-system';
import * as FileSystemLegacy from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

export type MediaFolder = 'scrapbook' | 'receipts' | 'voice' | 'docs';

export function normalizeNativeFileUri(uri: string): string {
  if (!uri || Platform.OS === 'web') return uri;
  return uri.startsWith('/') ? `file://${uri}` : uri;
}

function persistImageToFolder(
  asset: ImagePicker.ImagePickerAsset,
  folder: MediaFolder
): string {
  if (Platform.OS === 'web') {
    if (asset.base64) {
      const mime = asset.mimeType || 'image/jpeg';
      return `data:${mime};base64,${asset.base64}`;
    }
    return asset.uri;
  }

  try {
    const dir = new Directory(Paths.document, folder);
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
    const cleanUri = asset.uri.split('?')[0];
    const extMatch = cleanUri.match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
    const prefix = folder === 'receipts' ? 'rcpt' : 'snap';
    const dest = new File(
      dir,
      `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`
    );
    const src = new File(asset.uri);
    src.copySync(dest);
    return dest.uri;
  } catch {
    return asset.uri;
  }
}

async function pickMedia(
  source: 'camera' | 'gallery',
  folder: MediaFolder
): Promise<string | null> {
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      throw new Error('Camera permission is required to snap a photo.');
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      base64: Platform.OS === 'web',
    });
    if (result.canceled || !result.assets?.[0]?.uri) return null;
    return persistImageToFolder(result.assets[0], folder);
  }

  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Gallery permission is required to pick a photo.');
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.85,
    base64: Platform.OS === 'web',
  });
  if (result.canceled || !result.assets?.[0]?.uri) return null;
  return persistImageToFolder(result.assets[0], folder);
}

/** Picks 1 or more photos from the gallery at once for multi-photo Scrapbook albums. */
export async function pickMultipleImagesFromGallery(
  selectionLimit = 10
): Promise<string[]> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Gallery permission is required to pick photos.');
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit,
    quality: 0.85,
    base64: Platform.OS === 'web',
  });
  if (result.canceled || !result.assets?.length) return [];
  return result.assets
    .filter((a) => Boolean(a.uri))
    .map((asset) => persistImageToFolder(asset, 'scrapbook'));
}

export async function pickImageFromCamera(autoSaveToGallery = false): Promise<string | null> {
  const uri = await pickMedia('camera', 'scrapbook');
  if (uri && autoSaveToGallery) {
    saveImageToGallery(uri).catch(() => {});
  }
  return uri;
}

export function pickImageFromGallery(): Promise<string | null> {
  return pickMedia('gallery', 'scrapbook');
}

export function pickReceiptFromCamera(): Promise<string | null> {
  return pickMedia('camera', 'receipts');
}

export function pickReceiptFromGallery(): Promise<string | null> {
  return pickMedia('gallery', 'receipts');
}

export async function pickDocMedia(source: 'camera' | 'gallery'): Promise<string | null> {
  return pickMedia(source, 'docs');
}

/** Persists recorded audio clips cleanly across Web (base64 data URI) and Native (Paths.document/voice). */
export async function persistRecordedAudioUri(uri: string): Promise<string> {
  if (!uri) return uri;
  if (Platform.OS === 'web') {
    if (uri.startsWith('data:')) return uri;
    try {
      const res = await fetch(uri);
      const blob = await res.blob();
      return await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () =>
          resolve(typeof reader.result === 'string' ? reader.result : uri);
        reader.onerror = () => resolve(uri);
        reader.readAsDataURL(blob);
      });
    } catch {
      return uri;
    }
  }

  const normalizedSrc = normalizeNativeFileUri(uri);
  try {
    const dir = new Directory(Paths.document, 'voice');
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
    const cleanUri = normalizedSrc.split('?')[0];
    const ext = cleanUri.split('.').pop()?.toLowerCase() || 'm4a';
    const dest = new File(
      dir,
      `voice_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`
    );
    const src = new File(normalizedSrc);
    src.copySync(dest);
    return dest.uri;
  } catch {
    return normalizedSrc;
  }
}

/** Converts local file:// image or audio URIs into portable base64 data URIs when exporting backups. */
export async function toPortableImageUri(uri: string): Promise<string> {
  if (!uri || uri.startsWith('data:') || Platform.OS === 'web') return uri;
  try {
    const file = new File(uri);
    if (!file.exists) return uri;
    const b64 = await file.base64();
    const ext = uri.split('?')[0].split('.').pop()?.toLowerCase();
    const mime =
      ext === 'png'
        ? 'image/png'
        : ext === 'webp'
        ? 'image/webp'
        : ext === 'm4a' || ext === 'mp4'
        ? 'audio/mp4'
        : ext === 'webm'
        ? 'audio/webm'
        : ext === 'wav'
        ? 'audio/wav'
        : 'image/jpeg';
    return `data:${mime};base64,${b64}`;
  } catch {
    return uri;
  }
}

/** Materializes restored data:image/* or data:audio/* URIs onto native disk offline. */
export async function restorePortableImageUri(
  uri: string,
  folder: MediaFolder
): Promise<string> {
  if (!uri || Platform.OS === 'web' || !uri.startsWith('data:')) return uri;
  const match = uri.match(/^data:(?:image|audio)\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) return uri;
  try {
    const sub = match[1].toLowerCase();
    const ext =
      folder === 'voice'
        ? sub.includes('webm')
          ? 'webm'
          : sub.includes('wav')
          ? 'wav'
          : 'm4a'
        : sub.includes('png')
        ? 'png'
        : 'jpg';
    const base64Data = match[2];
    const dir = new Directory(Paths.document, folder);
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
    const dest = new File(
      dir,
      `restored_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`
    );
    dest.create({ intermediates: true, overwrite: true });
    await dest.write(base64Data, { encoding: 'base64' });
    return dest.uri;
  } catch {
    return uri;
  }
}

/** Saves an image URI to the phone's public Gallery inside the 'Travelmate' album. */
export async function saveImageToGallery(uri: string): Promise<boolean> {
  if (!uri || Platform.OS === 'web') return false;
  const perm = await MediaLibrary.requestPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Gallery permission is required to save this photo.');
  }
  const normalized = normalizeNativeFileUri(uri);
  const asset = await MediaLibrary.createAssetAsync(normalized);
  try {
    const album = await MediaLibrary.getAlbumAsync('Travelmate');
    if (album) {
      await MediaLibrary.addAssetsToAlbumAsync([asset], album, false);
    } else {
      await MediaLibrary.createAlbumAsync('Travelmate', asset, false);
    }
  } catch {
    // Asset is already saved in main MediaLibrary even if album grouping fails
  }
  return true;
}

/** Saves any image, receipt, or document to a user-selected folder (Downloads, SD Card, Drive). */
export async function saveFileToUserFolder(
  uri: string,
  fileName: string,
  mimeType = 'application/octet-stream'
): Promise<boolean> {
  if (!uri) return false;
  if (Platform.OS === 'android' && FileSystemLegacy.StorageAccessFramework) {
    const perm =
      await FileSystemLegacy.StorageAccessFramework.requestDirectoryPermissionsAsync();
    if (!perm.granted || !perm.directoryUri) {
      return false;
    }
    const cleanName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const destUri =
      await FileSystemLegacy.StorageAccessFramework.createFileAsync(
        perm.directoryUri,
        cleanName,
        mimeType
      );
    const normalized = normalizeNativeFileUri(uri);
    const b64 = await FileSystemLegacy.readAsStringAsync(normalized, {
      encoding: FileSystemLegacy.EncodingType.Base64,
    });
    await FileSystemLegacy.writeAsStringAsync(destUri, b64, {
      encoding: FileSystemLegacy.EncodingType.Base64,
    });
    return true;
  }

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(normalizeNativeFileUri(uri), { mimeType });
    return true;
  }
  return false;
}

/** Returns total file count and bytes used across Travelmate's internal media folders. */
export async function getTravelmateStorageStats(): Promise<{
  fileCount: number;
  totalBytes: number;
}> {
  if (Platform.OS === 'web') {
    return { fileCount: 0, totalBytes: 0 };
  }
  const folders: MediaFolder[] = ['scrapbook', 'receipts', 'docs', 'voice'];
  let fileCount = 0;
  let totalBytes = 0;

  for (const folder of folders) {
    try {
      const dir = new Directory(Paths.document, folder);
      if (!dir.exists) continue;
      for (const item of dir.list()) {
        if (item instanceof File) {
          fileCount += 1;
          totalBytes += item.size ?? 0;
        }
      }
    } catch {
      // Ignore inaccessible folder
    }
  }

  return { fileCount, totalBytes };
}

export interface TripStorageRow {
  tripId: string;
  title: string;
  emoji: string;
  bytes: number;
  fileCount: number;
}

export interface DetailedStorageReport {
  totalBytes: number;
  fileCount: number;
  photosBytes: number;
  voiceDocsBytes: number;
  orphanBytes: number;
  orphanUris: string[];
  byTrip: TripStorageRow[];
}

function normalizeUriKey(uri: string): string {
  return uri.replace(/^file:\/\//, '').split('?')[0];
}

export async function getDetailedStorageReport(params: {
  entries: Array<{
    tripId?: string | null;
    imageUri: string;
    mediaJson?: string | null;
    audioUri?: string | null;
  }>;
  trips: Array<{ id: string; title: string; emoji: string }>;
  docs: Array<{ tripId: string; uri: string }>;
  expenses: Array<{ tripId: string; receiptUri?: string | null }>;
}): Promise<DetailedStorageReport> {
  const refMap = new Map<string, { tripId: string; kind: 'photo' | 'voiceDoc' }>();
  const addRef = (uri: string | null | undefined, tripId: string, kind: 'photo' | 'voiceDoc') => {
    if (!uri) return;
    refMap.set(normalizeUriKey(uri), { tripId, kind });
  };

  for (const e of params.entries) {
    const tid = e.tripId || 'everyday';
    addRef(e.imageUri, tid, 'photo');
    if (e.mediaJson) {
      try {
        const parsed = JSON.parse(e.mediaJson) as Array<{ uri?: string }>;
        if (Array.isArray(parsed)) {
          for (const item of parsed) addRef(item?.uri, tid, 'photo');
        }
      } catch {}
    }
    addRef(e.audioUri, tid, 'voiceDoc');
  }
  for (const d of params.docs) addRef(d.uri, d.tripId, 'voiceDoc');
  for (const ex of params.expenses) addRef(ex.receiptUri, ex.tripId, 'photo');

  const tripById = new Map(params.trips.map((t) => [t.id, t]));
  const tripBuckets = new Map<string, { bytes: number; fileCount: number }>();
  const bumpTrip = (tid: string, bytes: number) => {
    const cur = tripBuckets.get(tid) ?? { bytes: 0, fileCount: 0 };
    cur.bytes += bytes;
    cur.fileCount += 1;
    tripBuckets.set(tid, cur);
  };

  let totalBytes = 0;
  let fileCount = 0;
  let photosBytes = 0;
  let voiceDocsBytes = 0;
  let orphanBytes = 0;
  const orphanUris: string[] = [];

  if (Platform.OS === 'web') {
    for (const [key, meta] of refMap.entries()) {
      const approx = key.startsWith('data:') ? Math.round(key.length * 0.75) : 120 * 1024;
      totalBytes += approx;
      fileCount += 1;
      if (meta.kind === 'photo') photosBytes += approx;
      else voiceDocsBytes += approx;
      bumpTrip(meta.tripId, approx);
    }
  } else {
    const folders: MediaFolder[] = ['scrapbook', 'receipts', 'docs', 'voice'];
    for (const folder of folders) {
      try {
        const dir = new Directory(Paths.document, folder);
        if (!dir.exists) continue;
        for (const item of dir.list()) {
          if (!(item instanceof File)) continue;
          const size = item.size ?? 0;
          totalBytes += size;
          fileCount += 1;
          const ref = refMap.get(normalizeUriKey(item.uri));
          if (!ref) {
            orphanBytes += size;
            orphanUris.push(item.uri);
          } else {
            if (folder === 'docs' || folder === 'voice' || ref.kind === 'voiceDoc') {
              voiceDocsBytes += size;
            } else {
              photosBytes += size;
            }
            bumpTrip(ref.tripId, size);
          }
        }
      } catch {
        // Ignore inaccessible folder
      }
    }
  }

  const byTrip: TripStorageRow[] = Array.from(tripBuckets.entries())
    .map(([tripId, stat]) => {
      const meta = tripById.get(tripId);
      return {
        tripId,
        title: meta?.title ?? 'Everyday',
        emoji: meta?.emoji ?? '📷',
        bytes: stat.bytes,
        fileCount: stat.fileCount,
      };
    })
    .sort((a, b) => b.bytes - a.bytes);

  return {
    totalBytes,
    fileCount,
    photosBytes,
    voiceDocsBytes,
    orphanBytes,
    orphanUris,
    byTrip,
  };
}

export async function cleanOrphanMediaFiles(
  orphanUris: string[]
): Promise<{ deletedCount: number; freedBytes: number }> {
  if (Platform.OS === 'web' || orphanUris.length === 0) {
    return { deletedCount: 0, freedBytes: 0 };
  }
  let deletedCount = 0;
  let freedBytes = 0;
  for (const uri of orphanUris) {
    try {
      const file = new File(uri);
      if (file.exists) {
        freedBytes += file.size ?? 0;
        file.delete();
        deletedCount += 1;
      }
    } catch {
      // Ignore locked/missing file
    }
  }
  return { deletedCount, freedBytes };
}

export async function exportAllPhotosToGallery(
  uris: string[]
): Promise<{ savedCount: number; failedCount: number }> {
  const unique = Array.from(new Set(uris.filter(Boolean)));
  let savedCount = 0;
  let failedCount = 0;
  for (const uri of unique) {
    try {
      const ok = await saveImageToGallery(uri);
      if (ok) savedCount += 1;
      else failedCount += 1;
    } catch {
      failedCount += 1;
    }
  }
  return { savedCount, failedCount };
}
