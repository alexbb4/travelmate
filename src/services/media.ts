import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

function persistImageToScrapbook(asset: ImagePicker.ImagePickerAsset): string {
  if (Platform.OS === 'web') {
    if (asset.base64) {
      const mime = asset.mimeType || 'image/jpeg';
      return `data:${mime};base64,${asset.base64}`;
    }
    return asset.uri;
  }

  try {
    const dir = new Directory(Paths.document, 'scrapbook');
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
    const cleanUri = asset.uri.split('?')[0];
    const extMatch = cleanUri.match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
    const dest = new File(
      dir,
      `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`
    );
    const src = new File(asset.uri);
    src.copySync(dest);
    return dest.uri;
  } catch {
    return asset.uri;
  }
}

export async function pickImageFromCamera(): Promise<string | null> {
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
  return persistImageToScrapbook(result.assets[0]);
}

export async function pickImageFromGallery(): Promise<string | null> {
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
  return persistImageToScrapbook(result.assets[0]);
}
