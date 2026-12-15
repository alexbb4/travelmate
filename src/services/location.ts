import * as Location from 'expo-location';

export interface DetectedLocation {
  granted: boolean;
  label: string | null;
  latitude: number | null;
  longitude: number | null;
}

/**
 * Requests foreground location permission and resolves coordinates + human-readable place label.
 * Returns `granted: false` if denied or unavailable so the UI can show a manual input fallback.
 */
export async function detectCurrentLocation(): Promise<DetectedLocation> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      return { granted: false, label: null, latitude: null, longitude: null };
    }

    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    const { latitude, longitude } = pos.coords;

    let label: string | null = null;
    try {
      const places = await Location.reverseGeocodeAsync({ latitude, longitude });
      const first = places[0];
      if (first) {
        const parts = [
          first.subregion || first.district || first.name,
          first.city || first.region,
        ]
          .map((p) => (typeof p === 'string' ? p.trim() : ''))
          .filter(Boolean);
        const unique = Array.from(new Set(parts));
        label = unique.join(', ') || null;
      }
    } catch {
      // Reverse geocoding can fail offline; coordinates still succeed
    }

    return {
      granted: true,
      label: label ?? `${latitude.toFixed(3)}, ${longitude.toFixed(3)}`,
      latitude,
      longitude,
    };
  } catch {
    return { granted: false, label: null, latitude: null, longitude: null };
  }
}
