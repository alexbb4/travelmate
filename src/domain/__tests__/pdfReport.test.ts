import { buildTripRecapHtml, escapeHtml } from '../pdfReport';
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
});
