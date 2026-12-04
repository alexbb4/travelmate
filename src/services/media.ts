import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

export type MediaFolder = 'scrapbook' | 'receipts';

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

/** Converts local file:// image URIs into portable base64 data URIs when exporting backups. */
export async function toPortableImageUri(uri: string): Promise<string> {
  if (!uri || uri.startsWith('data:') || Platform.OS === 'web') return uri;
  try {
    const file = new File(uri);
    if (!file.exists) return uri;
    const b64 = await file.base64();
    const ext = uri.split('?')[0].split('.').pop()?.toLowerCase();
    const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    return `data:${mime};base64,${b64}`;
  } catch {
    return uri;
  }
}

/** Materializes restored data:image/* URIs onto native disk so Scrapbook/receipts persist offline. */
export async function restorePortableImageUri(
  uri: string,
  folder: MediaFolder
): Promise<string> {
  if (!uri || Platform.OS === 'web' || !uri.startsWith('data:')) return uri;
  const match = uri.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) return uri;
  try {
    const ext = match[1].toLowerCase().includes('png') ? 'png' : 'jpg';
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
