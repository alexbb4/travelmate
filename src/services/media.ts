import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

export type MediaFolder = 'scrapbook' | 'receipts' | 'voice';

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

export function pickImageFromCamera(): Promise<string | null> {
  return pickMedia('camera', 'scrapbook');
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

  try {
    const dir = new Directory(Paths.document, 'voice');
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
    const cleanUri = uri.split('?')[0];
    const ext = cleanUri.split('.').pop()?.toLowerCase() || 'm4a';
    const dest = new File(
      dir,
      `voice_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`
    );
    const src = new File(uri);
    src.copySync(dest);
    return dest.uri;
  } catch {
    return uri;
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
