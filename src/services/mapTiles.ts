import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

export interface TileCoord {
  z: number;
  x: number;
  y: number;
}

const MAX_PRECACHE_TILES = 220;

export function latLonToTile(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lon + 180) / 360) * n);
  const latRad = (clampedLat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return {
    x: Math.max(0, Math.min(n - 1, x)),
    y: Math.max(0, Math.min(n - 1, y)),
  };
}

export function computeTripTileList(
  points: Array<{ latitude: number; longitude: number }>,
  minZoom = 11,
  maxZoom = 14
): { tiles: TileCoord[]; estimatedMb: number } {
  if (points.length === 0) return { tiles: [], estimatedMb: 0 };

  let minLat = points[0].latitude;
  let maxLat = points[0].latitude;
  let minLon = points[0].longitude;
  let maxLon = points[0].longitude;

  for (const p of points) {
    if (p.latitude < minLat) minLat = p.latitude;
    if (p.latitude > maxLat) maxLat = p.latitude;
    if (p.longitude < minLon) minLon = p.longitude;
    if (p.longitude > maxLon) maxLon = p.longitude;
  }

  // Add slight padding (~1.5km) around stops
  minLat -= 0.015;
  maxLat += 0.015;
  minLon -= 0.015;
  maxLon += 0.015;

  const tiles: TileCoord[] = [];
  for (let z = minZoom; z <= maxZoom; z += 1) {
    const tl = latLonToTile(maxLat, minLon, z);
    const br = latLonToTile(minLat, maxLon, z);
    for (let x = tl.x; x <= br.x; x += 1) {
      for (let y = tl.y; y <= br.y; y += 1) {
        tiles.push({ z, x, y });
        if (tiles.length >= MAX_PRECACHE_TILES) {
          return {
            tiles,
            estimatedMb: Number(((tiles.length * 28) / 1024).toFixed(1)),
          };
        }
      }
    }
  }

  return {
    tiles,
    estimatedMb: Number(((tiles.length * 28) / 1024).toFixed(1)),
  };
}

export function getMapTilesBaseUri(): string | null {
  if (Platform.OS === 'web') return null;
  try {
    const dir = new Directory(Paths.document, 'map_tiles');
    return dir.uri.replace(/\/$/, '');
  } catch {
    return null;
  }
}

export function countCachedMapTiles(tiles: TileCoord[]): number {
  if (Platform.OS === 'web' || tiles.length === 0) return 0;
  let cached = 0;
  for (const t of tiles) {
    try {
      const f = new File(Paths.document, 'map_tiles', String(t.z), String(t.x), `${t.y}.png`);
      if (f.exists) cached += 1;
    } catch {
      // Ignore
    }
  }
  return cached;
}

export async function downloadMapTilesForStops(
  points: Array<{ latitude: number; longitude: number }>,
  onProgress?: (state: { done: number; total: number }) => void
): Promise<{ downloaded: number; skipped: number; total: number }> {
  const { tiles } = computeTripTileList(points, 11, 14);
  const total = tiles.length;
  if (total === 0) return { downloaded: 0, skipped: 0, total: 0 };

  if (Platform.OS === 'web') {
    let done = 0;
    for (let i = 0; i < tiles.length; i += 6) {
      const batch = tiles.slice(i, i + 6);
      await Promise.all(
        batch.map((t) =>
          fetch(`https://tile.openstreetmap.org/${t.z}/${t.x}/${t.y}.png`).catch(() => null)
        )
      );
      done += batch.length;
      onProgress?.({ done, total });
    }
    return { downloaded: total, skipped: 0, total };
  }

  let downloaded = 0;
  let skipped = 0;
  let done = 0;

  for (let i = 0; i < tiles.length; i += 4) {
    const batch = tiles.slice(i, i + 4);
    await Promise.all(
      batch.map(async (t) => {
        try {
          const xDir = new Directory(Paths.document, 'map_tiles', String(t.z), String(t.x));
          if (!xDir.exists) {
            xDir.create({ intermediates: true, idempotent: true });
          }
          const dest = new File(xDir, `${t.y}.png`);
          if (dest.exists) {
            skipped += 1;
            return;
          }
          await File.downloadFileAsync(
            `https://tile.openstreetmap.org/${t.z}/${t.x}/${t.y}.png`,
            dest,
            {
              headers: { 'User-Agent': 'Travelmate/1.0' },
              idempotent: true,
            }
          );
          downloaded += 1;
        } catch {
          // Ignore individual tile fetch failure
        }
      })
    );
    done += batch.length;
    onProgress?.({ done, total });
  }

  return { downloaded, skipped, total };
}
