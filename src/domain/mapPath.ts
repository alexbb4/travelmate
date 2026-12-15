export type MapDatePreset = 'today' | '7d' | '1m' | '1y' | 'all' | 'custom';

export interface MapEntryInput {
  id: string;
  tripId: string | null;
  imageUri: string;
  title: string;
  locationLabel: string | null;
  vibeTag: string | null;
  latitude: number | null;
  longitude: number | null;
  createdAt: string;
}

export interface MapStop<T extends MapEntryInput = MapEntryInput> {
  entry: T;
  index: number;
  latitude: number;
  longitude: number;
  adaptiveTimeLabel: string;
  gapFromPrevLabel: string | null;
  distanceFromPrevKm: number;
}

export interface MapPathSummary<T extends MapEntryInput = MapEntryInput> {
  stops: MapStop<T>[];
  missingGpsCount: number;
  totalDistanceKm: number;
  spanMs: number;
  spanLabel: string;
  rangeHeaderLabel: string;
}

const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Great-circle Haversine distance in kilometers between two GPS points. */
export function haversineKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
): number {
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Formats elapsed time between two timestamps as '+45m', '+5h 15m', '+3d', '+4 mos', or '+1y 6m'. */
export function formatElapsedGap(fromMs: number, toMs: number): string {
  const diffMs = Math.max(0, toMs - fromMs);
  const totalMins = Math.round(diffMs / 60000);
  if (totalMins < 60) return `+${Math.max(1, totalMins)}m`;

  const totalHours = Math.floor(totalMins / 60);
  const remMins = totalMins % 60;
  if (totalHours < 24) {
    return remMins >= 10 ? `+${totalHours}h ${remMins}m` : `+${totalHours}h`;
  }

  const totalDays = Math.floor(totalHours / 24);
  if (totalDays < 30) return `+${totalDays}d`;

  const totalMonths = Math.floor(totalDays / 30);
  if (totalMonths < 12) return `+${totalMonths} mo${totalMonths === 1 ? '' : 's'}`;

  const years = Math.floor(totalMonths / 12);
  const remMonths = totalMonths % 12;
  return remMonths > 0 ? `+${years}y ${remMonths}m` : `+${years}y`;
}

/** Formats pin timestamp based on whether the route spans hours, days/months, or multiple years. */
export function formatAdaptivePinTime(
  iso: string,
  firstMs: number,
  lastMs: number
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const first = new Date(firstMs);
  const last = new Date(lastMs);

  const sameDay =
    first.getFullYear() === last.getFullYear() &&
    first.getMonth() === last.getMonth() &&
    first.getDate() === last.getDate();

  if (sameDay) {
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }

  const sameYear = first.getFullYear() === last.getFullYear();
  if (sameYear) {
    const dayStr = d.toLocaleDateString(undefined, { day: '2-digit', month: 'short' });
    const timeStr = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    return `${dayStr} • ${timeStr}`;
  }

  const shortYear = String(d.getFullYear()).slice(-2);
  const monthDay = d.toLocaleDateString(undefined, { day: '2-digit', month: 'short' });
  return `${monthDay} '${shortYear}`;
}

/** Computes start and end timestamps for quick date-range chips. */
export function getPresetDateRange(
  preset: MapDatePreset,
  now = new Date()
): { fromDate: Date | null; toDate: Date | null } {
  if (preset === 'all') return { fromDate: null, toDate: null };

  const end = new Date(now);
  end.setHours(23, 59, 59, 999);

  const start = new Date(now);
  if (preset === 'today') {
    start.setHours(0, 0, 0, 0);
  } else if (preset === '7d') {
    start.setDate(start.getDate() - 6);
    start.setHours(0, 0, 0, 0);
  } else if (preset === '1m') {
    start.setMonth(start.getMonth() - 1);
    start.setHours(0, 0, 0, 0);
  } else if (preset === '1y') {
    start.setFullYear(start.getFullYear() - 1);
    start.setHours(0, 0, 0, 0);
  }
  return { fromDate: start, toDate: end };
}

function formatShortDate(ms: number, includeYear: boolean): string {
  const d = new Date(ms);
  const md = d.toLocaleDateString(undefined, { day: '2-digit', month: 'short' });
  if (!includeYear) return md;
  return `${md} '${String(d.getFullYear()).slice(-2)}`;
}

/** Filters entries by date-time window, extracts GPS-tagged stops sorted chronologically, and computes route stats. */
export function buildMapPathSummary<T extends MapEntryInput>(
  entries: T[],
  options: {
    fromMs?: number | null;
    toMs?: number | null;
    tripId?: string | null;
  } = {}
): MapPathSummary<T> {
  const { fromMs = null, toMs = null, tripId = null } = options;

  const inRange = entries.filter((item) => {
    if (tripId === 'everyday' && item.tripId !== null) return false;
    if (tripId && tripId !== 'all' && tripId !== 'everyday' && item.tripId !== tripId) {
      return false;
    }
    const ts = new Date(item.createdAt).getTime();
    if (Number.isNaN(ts)) return false;
    if (fromMs !== null && ts < fromMs) return false;
    if (toMs !== null && ts > toMs) return false;
    return true;
  });

  const withGps = inRange
    .filter(
      (item) =>
        typeof item.latitude === 'number' &&
        Number.isFinite(item.latitude) &&
        typeof item.longitude === 'number' &&
        Number.isFinite(item.longitude)
    )
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const missingGpsCount = inRange.length - withGps.length;
  if (withGps.length === 0) {
    return {
      stops: [],
      missingGpsCount,
      totalDistanceKm: 0,
      spanMs: 0,
      spanLabel: 'No route',
      rangeHeaderLabel: 'No GPS stops in range',
    };
  }

  const firstMs = new Date(withGps[0].createdAt).getTime();
  const lastMs = new Date(withGps[withGps.length - 1].createdAt).getTime();
  const spanMs = Math.max(0, lastMs - firstMs);
  const multiYear =
    new Date(firstMs).getFullYear() !== new Date(lastMs).getFullYear();

  let totalDistanceKm = 0;
  const stops: MapStop<T>[] = withGps.map((entry, idx) => {
    const lat = entry.latitude as number;
    const lon = entry.longitude as number;
    let dist = 0;
    let gapLabel: string | null = null;
    if (idx > 0) {
      const prev = withGps[idx - 1];
      dist = haversineKm(
        { latitude: prev.latitude as number, longitude: prev.longitude as number },
        { latitude: lat, longitude: lon }
      );
      totalDistanceKm += dist;
      gapLabel = formatElapsedGap(
        new Date(prev.createdAt).getTime(),
        new Date(entry.createdAt).getTime()
      );
    }

    return {
      entry,
      index: idx,
      latitude: lat,
      longitude: lon,
      adaptiveTimeLabel: formatAdaptivePinTime(entry.createdAt, firstMs, lastMs),
      gapFromPrevLabel: gapLabel,
      distanceFromPrevKm: Number(dist.toFixed(1)),
    };
  });

  const spanLabel = stops.length > 1 ? formatElapsedGap(firstMs, lastMs).replace(/^\+/, '') : 'Single stop';
  const rangeHeaderLabel =
    stops.length > 1
      ? `${formatShortDate(firstMs, multiYear)} → ${formatShortDate(lastMs, multiYear)}`
      : formatShortDate(firstMs, true);

  return {
    stops,
    missingGpsCount,
    totalDistanceKm: Number(totalDistanceKm.toFixed(1)),
    spanMs,
    spanLabel,
    rangeHeaderLabel,
  };
}

export interface ScreenPointItem<T> {
  item: T;
  x: number;
  y: number;
}

export interface DeclutteredCluster<T> {
  x: number;
  y: number;
  items: T[];
}

/** Groups nearby projected screen points within `thresholdPx` so map pins never overlap. */
export function clusterScreenPoints<T>(
  points: ScreenPointItem<T>[],
  thresholdPx = 46
): DeclutteredCluster<T>[] {
  const clusters: DeclutteredCluster<T>[] = [];
  const tSq = thresholdPx * thresholdPx;

  for (const pt of points) {
    let matched: DeclutteredCluster<T> | null = null;
    for (const c of clusters) {
      const dx = pt.x - c.x;
      const dy = pt.y - c.y;
      if (dx * dx + dy * dy <= tSq) {
        matched = c;
        break;
      }
    }
    if (matched) {
      const n = matched.items.length;
      matched.x = (matched.x * n + pt.x) / (n + 1);
      matched.y = (matched.y * n + pt.y) / (n + 1);
      matched.items.push(pt.item);
    } else {
      clusters.push({ x: pt.x, y: pt.y, items: [pt.item] });
    }
  }
  return clusters;
}
