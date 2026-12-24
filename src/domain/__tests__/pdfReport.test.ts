import { buildTripRecapHtml, escapeHtml, selectPdfHighlightSnaps } from '../pdfReport';
import { summarizeTripByCurrency } from '../settlement';

describe('pdf trip recap builder', () => {
  test('escapes HTML special characters safely', () => {
    expect(escapeHtml('<script>"Rohan & Sam"</script>')).toBe(
      '&lt;script&gt;&quot;Rohan &amp; Sam&quot;&lt;/script&gt;'
    );
  });

  test('renders multi-currency summary, expenses, receipt tag, and linked snaps', () => {
    const expenses = [
      {
        id: 'e1',
        tripId: 't1',
        title: 'Dinner & <Drinks>',
        category: 'Food',
        amountMinor: 150000,
        currencyCode: 'INR',
        paidByPersonId: 'self',
        splitMode: 'equal' as const,
        receiptUri: 'file://receipt.jpg',
        createdAt: '2026-12-01T00:00:00.000Z',
        splits: [
          { personId: 'self', shareMinor: 75000 },
          { personId: 'rohan', shareMinor: 75000 },
        ],
      },
    ];
    const summaries = summarizeTripByCurrency({
      expenses,
      settlements: [],
      memberIds: ['self', 'rohan'],
      ownerPersonId: 'self',
    });

    const html = buildTripRecapHtml({
      tripTitle: 'Coorg Trip',
      tripEmoji: '🏔️',
      summaries,
      expenses,
      settlements: [],
      peopleById: { self: { name: 'Sam' }, rohan: { name: 'Rohan' } },
      linkedSnaps: [{ title: 'Corner Coffee', locationLabel: 'Madikeri', createdAt: '2026-12-01' }],
    });

    expect(html).toContain('Coorg Trip');
    expect(html).toContain('Dinner &amp; &lt;Drinks&gt; [Receipt]');
    expect(html).toContain('Corner Coffee — Madikeri');
    expect(html).toContain('Rohan');
    expect(html).toContain('₹750');

    const photoHtml = buildTripRecapHtml({
      tripTitle: 'Coorg Trip',
      summaries,
      expenses,
      settlements: [],
      peopleById: { self: { name: 'Sam' }, rohan: { name: 'Rohan' } },
      linkedSnaps: [
        {
          title: 'Sunset Peak',
          locationLabel: 'Coorg',
          caption: 'Great view!',
          imageUri: 'file://sunset.jpg',
          createdAt: '2026-12-01',
        },
      ],
      includePhotos: true,
    });
    expect(photoHtml).toContain('class="snapGrid"');
    expect(photoHtml).toContain('file://sunset.jpg');
    expect(photoHtml).toContain('Great view!');
  });

  test('selects up to 3 favorites first, otherwise caps random photos at 3 and reports exact count', () => {
    const manySnaps = [
      { title: 'Snap 1', imageUri: 'file://1.jpg', createdAt: '2026-12-01', isFavorite: false },
      { title: 'Fav Old', imageUri: 'file://2.jpg', createdAt: '2026-12-02', isFavorite: true },
      { title: 'Snap 3', imageUri: 'file://3.jpg', createdAt: '2026-12-03', isFavorite: false },
      { title: 'Fav New', imageUri: 'file://4.jpg', createdAt: '2026-12-04', isFavorite: true },
      { title: 'Fav No Photo', imageUri: null, createdAt: '2026-12-05', isFavorite: true },
    ];
    const pickedFavs = selectPdfHighlightSnaps(manySnaps, 3);
    expect(pickedFavs.map((s) => s.title)).toEqual(['Fav New', 'Fav Old']);

    const nonFavs = [
      { title: 'A', imageUri: 'file://a.jpg', createdAt: '2026-12-01', isFavorite: false },
      { title: 'B', imageUri: 'file://b.jpg', createdAt: '2026-12-02', isFavorite: false },
      { title: 'C', imageUri: 'file://c.jpg', createdAt: '2026-12-03', isFavorite: false },
      { title: 'D', imageUri: 'file://d.jpg', createdAt: '2026-12-04', isFavorite: false },
    ];
    const pickedRandom = selectPdfHighlightSnaps(nonFavs, 3);
    expect(pickedRandom).toHaveLength(3);

    const html = buildTripRecapHtml({
      tripTitle: 'Goa',
      summaries: [],
      expenses: [],
      settlements: [],
      peopleById: {},
      linkedSnaps: manySnaps,
      includePhotos: true,
    });
    expect(html).toContain('Trip Highlights (showing 2 of 5)');

    const preselectedHtml = buildTripRecapHtml({
      tripTitle: 'Goa',
      summaries: [],
      expenses: [],
      settlements: [],
      peopleById: {},
      linkedSnaps: nonFavs,
      highlightSnaps: [
        {
          title: 'Embedded One',
          imageUri: 'data:image/jpeg;base64,ABC123',
          createdAt: '2026-12-01',
        },
      ],
      includePhotos: true,
    });
    expect(preselectedHtml).toContain('Trip Highlights (showing 1 of 4)');
    expect(preselectedHtml).toContain('data:image/jpeg;base64,ABC123');
  });
});
