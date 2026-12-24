import { buildTripCountdownBanner } from '../tripCountdown';
import { findOnThisDayEntries } from '../scrapbookTimeline';

describe('tripCountdown & onThisDay helpers', () => {
  test('builds upcoming countdown banner with remaining packing and next itinerary item', () => {
    const now = new Date(2026, 11, 20); // Dec 20, 2026
    const banner = buildTripCountdownBanner(
      [
        {
          id: 't_goa',
          title: 'Goa Escape',
          emoji: '🏖️',
          startDate: '2026-12-24',
          endDate: '2026-12-27',
        },
      ],
      { t_goa: [{ isPacked: true }, { isPacked: false }, { isPacked: false }] },
      { t_goa: [{ dayNumber: 1, timeLabel: '5:30 PM', title: 'Baga Beach', isDone: false }] },
      now
    );

    expect(banner).not.toBeNull();
    expect(banner?.badgeText).toBe('UPCOMING • IN 4 DAYS');
    expect(banner?.packedCount).toBe(1);
    expect(banner?.totalPacking).toBe(3);
    expect(banner?.subtitleText).toContain('2 packing items left');
    expect(banner?.subtitleText).toContain('Day 1: Baga Beach at 5:30 PM');
  });

  test('finds On This Day exact year matches before month fallback', () => {
    const now = new Date(2026, 11, 24);
    const result = findOnThisDayEntries(
      [
        {
          id: 'm1',
          tripId: null,
          title: 'Last Year Sunset',
          caption: null,
          locationLabel: null,
          markupsJson: '{"strokes":[],"pins":[]}',
          createdAt: '2025-12-24T10:00:00.000Z',
        },
        {
          id: 'm2',
          tripId: null,
          title: 'Same Day Last Month',
          caption: null,
          locationLabel: null,
          markupsJson: '{"strokes":[],"pins":[]}',
          createdAt: '2026-11-24T10:00:00.000Z',
        },
      ],
      now
    );

    expect(result?.label).toBe('On This Day • 1 Year Ago');
    expect(result?.entries.map((e) => e.id)).toEqual(['m1']);
  });
});
