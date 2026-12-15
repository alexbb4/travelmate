import {
  computeBudgetStatus,
  computeCategorySpend,
  computeTripPulse,
  findActiveTripForDate,
  toLocalDateKey,
} from '../tripInsights';

describe('tripInsights domain helpers', () => {
  it('computes budget status across healthy, warning, and over-budget thresholds', () => {
    const healthy = computeBudgetStatus(100000, 50000, 2);
    expect(healthy.percentUsed).toBe(50);
    expect(healthy.tone).toBe('healthy');
    expect(healthy.remainingMinor).toBe(50000);
    expect(healthy.dailyAvgMinor).toBe(25000);

    const warn = computeBudgetStatus(100000, 85000, 5);
    expect(warn.tone).toBe('warning');
    expect(warn.percentUsed).toBe(85);

    const over = computeBudgetStatus(100000, 115000, 4);
    expect(over.tone).toBe('over');
    expect(over.remainingMinor).toBe(-15000);
  });

  it('aggregates category spend slices sorted descending by amount', () => {
    const slices = computeCategorySpend(
      [
        { category: 'Food', amountMinor: 3000, currencyCode: 'INR' },
        { category: 'Stay', amountMinor: 7000, currencyCode: 'INR' },
        { category: 'Food', amountMinor: 1000, currencyCode: 'USD' },
      ],
      'INR'
    );
    expect(slices).toHaveLength(2);
    expect(slices[0].category).toBe('Stay');
    expect(slices[0].percent).toBe(70);
    expect(slices[1].category).toBe('Food');
    expect(slices[1].percent).toBe(30);
  });

  it('computes Scrapbook Trip Pulse counts and day span', () => {
    const pulse = computeTripPulse([
      {
        audioUri: 'file:///voice1.m4a',
        isFavorite: true,
        createdAt: '2026-12-01T10:00:00.000Z',
      },
      {
        audioUri: null,
        isFavorite: false,
        createdAt: '2026-12-04T12:00:00.000Z',
      },
    ]);
    expect(pulse.memories).toBe(2);
    expect(pulse.voiceStories).toBe(1);
    expect(pulse.favorites).toBe(1);
    expect(pulse.daysSpan).toBe(4);
  });

  it('finds active trip matching today within startDate..endDate inclusive', () => {
    const refDate = new Date(2026, 11, 12, 14, 0, 0); // 2026-12-12
    expect(toLocalDateKey(refDate)).toBe('2026-12-12');

    const trips = [
      {
        id: 't_past',
        title: 'Past Trip',
        emoji: '🏔️',
        startDate: '2026-11-01',
        endDate: '2026-11-05',
        createdAt: '2026-11-01T00:00:00Z',
      },
      {
        id: 't_active',
        title: 'Goa Escape',
        emoji: '🏖️',
        startDate: '2026-12-10',
        endDate: '2026-12-15',
        createdAt: '2026-12-01T00:00:00Z',
      },
      {
        id: 't_future',
        title: 'New Year',
        emoji: '🎉',
        startDate: '2026-12-28',
        endDate: '2027-01-02',
        createdAt: '2026-12-05T00:00:00Z',
      },
    ];

    expect(findActiveTripForDate(trips, refDate)?.id).toBe('t_active');
    expect(findActiveTripForDate(trips, new Date(2026, 11, 10))?.id).toBe('t_active');
    expect(findActiveTripForDate(trips, new Date(2026, 11, 15))?.id).toBe('t_active');
    expect(findActiveTripForDate(trips, new Date(2026, 11, 20))).toBeNull();
  });
});
