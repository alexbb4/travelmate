import { computeTravelStats } from '../travelStats';

describe('travelStats', () => {
  test('computes trips, memories, unique places, distance, favorites, top vibe, and spend', () => {
    const res = computeTravelStats(
      [
        { id: 't1', title: 'Goa', emoji: '🏖️' },
        { id: 't2', title: 'Coorg', emoji: '🏔️' },
      ],
      [
        {
          id: 's1',
          tripId: 't1',
          locationLabel: 'Baga',
          latitude: 15.55,
          longitude: 73.75,
          isFavorite: true,
          vibeTag: 'food',
          createdAt: '2026-01-10T10:00:00.000Z',
        },
        {
          id: 's2',
          tripId: 't1',
          locationLabel: 'baga ',
          latitude: 15.55,
          longitude: 73.75,
          isFavorite: false,
          vibeTag: 'food',
          createdAt: '2026-01-11T10:00:00.000Z',
        },
        {
          id: 's3',
          tripId: 't2',
          locationLabel: 'Madikeri',
          latitude: 12.42,
          longitude: 75.74,
          isFavorite: true,
          vibeTag: 'view',
          createdAt: '2026-02-01T10:00:00.000Z',
        },
      ],
      [
        { amountMinor: 240000, currencyCode: 'INR' },
        { amountMinor: 120000, currencyCode: 'INR' },
      ]
    );

    expect(res.totalTrips).toBe(2);
    expect(res.totalMemories).toBe(3);
    expect(res.uniquePlaces).toBe(2);
    expect(res.favoritesCount).toBe(2);
    expect(res.totalDistanceKm).toBeGreaterThan(350);
    expect(res.topVibe?.id).toBe('food');
    expect(res.topVibe?.count).toBe(2);
    expect(res.spendByCurrency).toEqual([{ currencyCode: 'INR', totalMinor: 360000 }]);
    expect(res.tripsBreakdown[0]).toEqual({ tripId: 't1', title: 'Goa', emoji: '🏖️', count: 2 });
  });
});
