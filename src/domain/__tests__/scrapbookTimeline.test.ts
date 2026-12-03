import {
  distributeMasonryColumns,
  filterScrapbookEntries,
  groupEntriesByDate,
  splitMasonryColumns,
  type TimelineEntryLike,
} from '../scrapbookTimeline';

describe('scrapbookTimeline', () => {
  const sample: TimelineEntryLike[] = [
    {
      id: '1',
      tripId: null,
      title: 'Corner Coffee Bar',
      caption: 'Great espresso',
      locationLabel: 'Indiranagar',
      markupsJson: JSON.stringify({
        strokes: [],
        pins: [{ id: 'p1', text: 'Try sourdough toast', x: 0.3, y: 0.3, color: '#FBBF24' }],
      }),
      createdAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: '2',
      tripId: 'trip_goa',
      title: 'Anjuna Sunset',
      caption: 'Beach walk',
      locationLabel: 'North Goa',
      markupsJson: '{"strokes":[],"pins":[]}',
      createdAt: '2026-11-30T12:00:00.000Z',
    },
    {
      id: '3',
      tripId: 'trip_goa',
      title: 'Scooter Parking',
      caption: null,
      locationLabel: 'Baga Lane',
      markupsJson: '{"strokes":[],"pins":[]}',
      createdAt: '2026-10-15T09:00:00.000Z',
    },
  ];

  it('filters by trip/everyday and searches title, location, and markup pin text', () => {
    expect(filterScrapbookEntries(sample, { tripFilter: 'everyday' }).map((e) => e.id)).toEqual([
      '1',
    ]);
    expect(filterScrapbookEntries(sample, { tripFilter: 'trip_goa' }).map((e) => e.id)).toEqual([
      '2',
      '3',
    ]);
    expect(filterScrapbookEntries(sample, { query: 'sourdough' }).map((e) => e.id)).toEqual([
      '1',
    ]);
    expect(filterScrapbookEntries(sample, { query: 'baga' }).map((e) => e.id)).toEqual(['3']);
  });

  it('groups entries into Today, Yesterday, and Month buckets', () => {
    const now = new Date('2026-12-01T18:00:00.000Z');
    const groups = groupEntriesByDate(sample, now);
    expect(groups).toHaveLength(3);
    expect(groups[0].label).toContain('Today');
    expect(groups[1].label).toContain('Yesterday');
    expect(groups[2].label).toContain('October');
  });

  it('splits items into balanced 2, 3, and 4 masonry columns for phones and tablets', () => {
    const { left, right } = splitMasonryColumns(sample);
    expect(left.length + right.length).toBe(3);
    expect(left[0].entry.id).toBe('1');
    expect(right[0].entry.id).toBe('2');

    const threeCols = distributeMasonryColumns(sample, 3);
    expect(threeCols).toHaveLength(3);
    expect(threeCols.map((c) => c.length)).toEqual([1, 1, 1]);

    const fourCols = distributeMasonryColumns([...sample, { ...sample[0], id: '4' }], 4);
    expect(fourCols).toHaveLength(4);
    expect(fourCols.reduce((acc, c) => acc + c.length, 0)).toBe(4);
  });
});
