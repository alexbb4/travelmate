import { buildPassportStamps } from '../passport';

describe('passport stamps', () => {
  test('generates deduplicated vintage stamps from trips and unique snap locations', () => {
    const stamps = buildPassportStamps(
      [
        {
          id: 't_goa',
          title: 'Goa',
          emoji: '🏖️',
          startDate: '2026-12-10',
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      [
        { locationLabel: 'Goa, India', createdAt: '2026-12-11T00:00:00.000Z' },
        { locationLabel: 'Hampi, Karnataka', createdAt: '2026-02-07T00:00:00.000Z' },
        { locationLabel: 'hampi', createdAt: '2026-02-08T00:00:00.000Z' },
      ]
    );

    expect(stamps.map((s) => s.title)).toEqual(['GOA', 'HAMPI']);
    expect(stamps[0].kind).toBe('trip');
    expect(stamps[0].dateLabel).toBe('DEC 2026');
    expect(stamps[1].kind).toBe('place');
    expect(stamps[1].dateLabel).toBe('FEB 2026');
  });
});
