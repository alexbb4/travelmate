export interface CountdownTripLike {
  id: string;
  title: string;
  emoji: string;
  startDate: string | null;
  endDate: string | null;
}

export interface CountdownPackingLike {
  isPacked: boolean;
}

export interface CountdownItineraryLike {
  dayNumber: number;
  timeLabel: string;
  title: string;
  isDone: boolean;
}

export interface TripCountdownBanner {
  tripId: string;
  title: string;
  emoji: string;
  badgeText: string;
  subtitleText: string;
  packedCount: number;
  totalPacking: number;
  isActive: boolean;
}

function parseLocalDate(iso: string | null): Date | null {
  if (!iso) return null;
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * Picks the most relevant active or upcoming trip (within the next 60 days)
 * and builds a concise countdown / today's plan summary for the Trips banner.
 */
export function buildTripCountdownBanner(
  trips: CountdownTripLike[],
  packingByTrip: Record<string, CountdownPackingLike[]>,
  itineraryByTrip: Record<string, CountdownItineraryLike[]>,
  now: Date = new Date()
): TripCountdownBanner | null {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const DAY_MS = 1000 * 60 * 60 * 24;

  let activeCandidate: { trip: CountdownTripLike; dayNum: number } | null = null;
  let upcomingCandidate: { trip: CountdownTripLike; daysUntil: number } | null = null;

  for (const trip of trips) {
    const start = parseLocalDate(trip.startDate);
    if (!start) continue;
    const startMs = start.getTime();
    const end = parseLocalDate(trip.endDate);
    const endMs = end ? end.getTime() : startMs;

    if (today >= startMs && today <= endMs) {
      const dayNum = Math.floor((today - startMs) / DAY_MS) + 1;
      if (!activeCandidate || dayNum < activeCandidate.dayNum) {
        activeCandidate = { trip, dayNum };
      }
      continue;
    }

    if (startMs > today) {
      const daysUntil = Math.round((startMs - today) / DAY_MS);
      if (daysUntil <= 60 && (!upcomingCandidate || daysUntil < upcomingCandidate.daysUntil)) {
        upcomingCandidate = { trip, daysUntil };
      }
    }
  }

  const chosen = activeCandidate?.trip ?? upcomingCandidate?.trip;
  if (!chosen) return null;

  const isActive = Boolean(activeCandidate);
  const packing = packingByTrip[chosen.id] ?? [];
  const totalPacking = packing.length;
  const packedCount = packing.filter((p) => p.isPacked).length;
  const remainingPack = Math.max(0, totalPacking - packedCount);

  const itinerary = itineraryByTrip[chosen.id] ?? [];
  const targetDay = activeCandidate ? activeCandidate.dayNum : 1;
  const nextPlan =
    itinerary.find((it) => it.dayNumber === targetDay && !it.isDone) ??
    itinerary.find((it) => !it.isDone) ??
    null;

  const parts: string[] = [];
  if (remainingPack > 0) {
    parts.push(`${remainingPack} packing ${remainingPack === 1 ? 'item' : 'items'} left`);
  } else if (totalPacking > 0) {
    parts.push('Packing complete ✓');
  }
  if (nextPlan) {
    const when = nextPlan.timeLabel ? ` at ${nextPlan.timeLabel}` : '';
    parts.push(`Day ${nextPlan.dayNumber}: ${nextPlan.title}${when}`);
  }

  const badgeText = activeCandidate
    ? `ACTIVE • DAY ${activeCandidate.dayNum}`
    : upcomingCandidate!.daysUntil === 1
    ? 'UPCOMING • TOMORROW'
    : `UPCOMING • IN ${upcomingCandidate!.daysUntil} DAYS`;

  return {
    tripId: chosen.id,
    title: chosen.title,
    emoji: chosen.emoji,
    badgeText,
    subtitleText: parts.join(' • ') || (isActive ? 'Enjoy your trip!' : 'Tap to review your checklist & plan'),
    packedCount,
    totalPacking,
    isActive,
  };
}
