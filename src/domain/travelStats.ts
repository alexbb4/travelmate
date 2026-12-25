import { haversineKm } from './mapPath';
import { VIBE_TAGS } from './tripInsights';

export interface StatsTripLike {
  id: string;
  title: string;
  emoji: string;
}

export interface StatsScrapbookLike {
  id: string;
  tripId: string | null;
  locationLabel: string | null;
  latitude: number | null;
  longitude: number | null;
  isFavorite: boolean;
  vibeTag: string | null;
  createdAt: string;
}

export interface StatsExpenseLike {
  amountMinor: number;
  currencyCode: string;
}

export interface TravelStatsSummary {
  totalTrips: number;
  totalMemories: number;
  uniquePlaces: number;
  totalDistanceKm: number;
  favoritesCount: number;
  topVibe: { id: string; label: string; emoji: string; count: number } | null;
  spendByCurrency: { currencyCode: string; totalMinor: number }[];
  tripsBreakdown: { tripId: string; title: string; emoji: string; count: number }[];
}

export function computeTravelStats(
  trips: StatsTripLike[],
  snaps: StatsScrapbookLike[],
  expenses: StatsExpenseLike[]
): TravelStatsSummary {
  const placeSet = new Set<string>();
  const vibeCounts = new Map<string, number>();
  const countByTrip = new Map<string, number>();
  let favoritesCount = 0;

  for (const s of snaps) {
    if (s.isFavorite) favoritesCount += 1;
    if (s.locationLabel && s.locationLabel.trim()) {
      placeSet.add(s.locationLabel.trim().toLowerCase());
    }
    if (s.vibeTag) {
      vibeCounts.set(s.vibeTag, (vibeCounts.get(s.vibeTag) ?? 0) + 1);
    }
    if (s.tripId) {
      countByTrip.set(s.tripId, (countByTrip.get(s.tripId) ?? 0) + 1);
    }
  }

  // Distance across chronological GPS-tagged memories
  const gpsSnaps = snaps
    .filter((s) => s.latitude != null && s.longitude != null)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  let totalDistanceKm = 0;
  for (let i = 1; i < gpsSnaps.length; i += 1) {
    const prev = gpsSnaps[i - 1];
    const curr = gpsSnaps[i];
    totalDistanceKm += haversineKm(
      { latitude: prev.latitude!, longitude: prev.longitude! },
      { latitude: curr.latitude!, longitude: curr.longitude! }
    );
  }

  let topVibe: TravelStatsSummary['topVibe'] = null;
  for (const [id, count] of vibeCounts.entries()) {
    if (!topVibe || count > topVibe.count) {
      const meta = VIBE_TAGS.find((v) => v.id === id);
      topVibe = {
        id,
        label: meta?.label ?? id,
        emoji: meta?.emoji ?? '🏷️',
        count,
      };
    }
  }

  const spendMap = new Map<string, number>();
  for (const e of expenses) {
    spendMap.set(e.currencyCode, (spendMap.get(e.currencyCode) ?? 0) + e.amountMinor);
  }
  const spendByCurrency = Array.from(spendMap.entries())
    .map(([currencyCode, totalMinor]) => ({ currencyCode, totalMinor }))
    .sort((a, b) => b.totalMinor - a.totalMinor);

  const tripsBreakdown = trips
    .map((t) => ({
      tripId: t.id,
      title: t.title,
      emoji: t.emoji,
      count: countByTrip.get(t.id) ?? 0,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    totalTrips: trips.length,
    totalMemories: snaps.length,
    uniquePlaces: placeSet.size,
    totalDistanceKm: Math.round(totalDistanceKm),
    favoritesCount,
    topVibe,
    spendByCurrency,
    tripsBreakdown,
  };
}
