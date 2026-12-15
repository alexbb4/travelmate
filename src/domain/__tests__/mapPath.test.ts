import {
  buildMapPathSummary,
  clusterScreenPoints,
  formatAdaptivePinTime,
  formatElapsedGap,
  getPresetDateRange,
  haversineKm,
  type MapEntryInput,
} from '../mapPath';

function makeEntry(
  id: string,
  createdAt: string,
  latitude: number | null,
  longitude: number | null,
  tripId: string | null = 't1'
): MapEntryInput {
  return {
    id,
    tripId,
    imageUri: `file:///tmp/${id}.jpg`,
    title: `Stop ${id}`,
    locationLabel: `Place ${id}`,
    vibeTag: 'chill',
    latitude,
    longitude,
    createdAt,
  };
}

describe('mapPath domain helpers', () => {
  it('computes Haversine distance accurately between Kochi and Munnar (~100 km)', () => {
    const dist = haversineKm(
      { latitude: 9.9312, longitude: 76.2673 },
      { latitude: 10.0889, longitude: 77.0595 }
    );
    expect(dist).toBeGreaterThan(80);
    expect(dist).toBeLessThan(110);
  });

  it('formats elapsed gaps cleanly across minutes, hours, days, months, and years', () => {
    const base = new Date('2025-01-01T08:00:00Z').getTime();
    expect(formatElapsedGap(base, base + 20 * 60000)).toBe('+20m');
    expect(formatElapsedGap(base, base + 5 * 3600000 + 15 * 60000)).toBe('+5h 15m');
    expect(formatElapsedGap(base, base + 3 * 86400000)).toBe('+3d');
    expect(formatElapsedGap(base, base + 125 * 86400000)).toBe('+4 mos');
    expect(formatElapsedGap(base, base + 540 * 86400000)).toBe('+1y 6m');
  });

  it('formats adaptive pin timestamps across same-day vs multi-year ranges', () => {
    const d1 = new Date('2025-01-14T08:15:00Z').getTime();
    const d2SameDay = new Date('2025-01-14T17:45:00Z').getTime();
    const d3NextYear = new Date('2026-12-09T10:00:00Z').getTime();

    const sameDayLbl = formatAdaptivePinTime('2025-01-14T08:15:00Z', d1, d2SameDay);
    expect(sameDayLbl).not.toContain("'25");

    const multiYearLbl = formatAdaptivePinTime('2025-01-14T08:15:00Z', d1, d3NextYear);
    expect(multiYearLbl).toContain("'25");
  });

  it('sorts stops chronologically, separates missing GPS, and respects date range', () => {
    const entries: MapEntryInput[] = [
      makeEntry('3', '2026-12-09T10:00:00Z', 9.9312, 76.2673),
      makeEntry('no_gps', '2025-06-01T12:00:00Z', null, null),
      makeEntry('1', '2025-01-14T08:00:00Z', 10.0889, 77.0595),
      makeEntry('2', '2025-05-18T14:00:00Z', 15.2993, 74.124),
    ];

    const summary = buildMapPathSummary(entries);
    expect(summary.stops.map((s) => s.entry.id)).toEqual(['1', '2', '3']);
    expect(summary.missingGpsCount).toBe(1);
    expect(summary.totalDistanceKm).toBeGreaterThan(1000);
    expect(summary.stops[1].gapFromPrevLabel).toBe('+4 mos');

    const filtered2025 = buildMapPathSummary(entries, {
      fromMs: new Date('2025-01-01T00:00:00Z').getTime(),
      toMs: new Date('2025-12-31T23:59:59Z').getTime(),
    });
    expect(filtered2025.stops.map((s) => s.entry.id)).toEqual(['1', '2']);
    expect(filtered2025.missingGpsCount).toBe(1);
  });

  it('returns valid bounds for preset date ranges', () => {
    const now = new Date('2026-12-09T15:00:00Z');
    const today = getPresetDateRange('today', now);
    expect(today.fromDate).not.toBeNull();
    expect(today.toDate).not.toBeNull();
    expect((today.fromDate as Date).getTime()).toBeLessThanOrEqual((today.toDate as Date).getTime());

    const all = getPresetDateRange('all', now);
    expect(all.fromDate).toBeNull();
    expect(all.toDate).toBeNull();
  });

  it('declusters nearby projected screen points within thresholdPx', () => {
    const clusters = clusterScreenPoints(
      [
        { item: 'a', x: 100, y: 100 },
        { item: 'b', x: 112, y: 110 },
        { item: 'c', x: 260, y: 240 },
      ],
      46
    );
    expect(clusters).toHaveLength(2);
    expect(clusters[0].items).toEqual(['a', 'b']);
    expect(clusters[1].items).toEqual(['c']);
  });
});
