export interface PassportTripLike {
  id: string;
  title: string;
  emoji: string;
  startDate: string | null;
  createdAt: string;
}

export interface PassportSnapLike {
  locationLabel: string | null;
  createdAt: string;
}

export interface PassportStamp {
  id: string;
  title: string;
  dateLabel: string;
  icon: string;
  inkColor: string;
  shape: 'oval' | 'rect' | 'circle' | 'pill';
  rotationDeg: string;
  kind: 'trip' | 'place';
}

const INK_PALETTE = [
  '#059669', // emerald
  '#2563EB', // royal blue
  '#DC2626', // coral/crimson
  '#4F46E5', // indigo
  '#D97706', // amber
  '#0D9488', // teal
];

const SHAPES: PassportStamp['shape'][] = ['oval', 'rect', 'circle', 'pill'];
const ROTATIONS = ['-6deg', '4deg', '-3deg', '6deg', '-5deg', '3deg'];

function hashIndex(seed: string, mod: number): number {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) {
    h = (h * 31 + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(h) % mod;
}

function formatStampDate(iso: string | null): string {
  if (!iso) return 'VISITED';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'VISITED';
  return d
    .toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    .toUpperCase();
}

/**
 * Generates collectible vintage ink passport stamps from existing trips and
 * unique snap locations (case-insensitive deduplicated).
 */
export function buildPassportStamps(
  trips: PassportTripLike[],
  snaps: PassportSnapLike[]
): PassportStamp[] {
  const stamps: PassportStamp[] = [];
  const seenLabels = new Set<string>();

  for (const trip of trips) {
    const clean = trip.title.trim().toUpperCase().slice(0, 14);
    if (!clean) continue;
    seenLabels.add(clean.toLowerCase());
    const idx = hashIndex(trip.id, INK_PALETTE.length);
    stamps.push({
      id: `trip_${trip.id}`,
      title: clean,
      dateLabel: formatStampDate(trip.startDate ?? trip.createdAt),
      icon: trip.emoji || '✈️',
      inkColor: INK_PALETTE[idx],
      shape: SHAPES[hashIndex(trip.id + 's', SHAPES.length)],
      rotationDeg: ROTATIONS[hashIndex(trip.id + 'r', ROTATIONS.length)],
      kind: 'trip',
    });
  }

  for (const snap of snaps) {
    const raw = snap.locationLabel?.trim();
    if (!raw) continue;
    const shortName = raw.split(',')[0].trim().toUpperCase().slice(0, 14);
    if (!shortName || seenLabels.has(shortName.toLowerCase())) continue;
    seenLabels.add(shortName.toLowerCase());
    const idx = hashIndex(shortName, INK_PALETTE.length);
    stamps.push({
      id: `place_${shortName}`,
      title: shortName,
      dateLabel: formatStampDate(snap.createdAt),
      icon: '📍',
      inkColor: INK_PALETTE[idx],
      shape: SHAPES[hashIndex(shortName + 's', SHAPES.length)],
      rotationDeg: ROTATIONS[hashIndex(shortName + 'r', ROTATIONS.length)],
      kind: 'place',
    });
  }

  return stamps;
}
