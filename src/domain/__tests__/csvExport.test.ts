import { buildTripBillsCsv, escapeCsvCell } from '../csvExport';

describe('trip bills CSV export', () => {
  test('escapes commas, quotes, and newlines properly', () => {
    expect(escapeCsvCell('Dinner, "Beach"')).toBe('"Dinner, ""Beach"""');
    expect(escapeCsvCell('Simple')).toBe('Simple');
  });

  test('exports itemized expenses with splits and settlements', () => {
    const csv = buildTripBillsCsv({
      tripTitle: 'Goa Escape',
      peopleById: { self: { name: 'You' }, sam: { name: 'Sam' } },
      expenses: [
        {
          id: 'e1',
          tripId: 't_goa',
          title: 'Shack Dinner, Drinks',
          category: 'Food',
          amountMinor: 240000,
          currencyCode: 'INR',
          paidByPersonId: 'self',
          splitMode: 'equal',
          createdAt: '2026-12-20T18:00:00.000Z',
          splits: [
            { personId: 'self', shareMinor: 120000 },
            { personId: 'sam', shareMinor: 120000 },
          ],
        },
      ],
      settlements: [
        {
          id: 's1',
          tripId: 't_goa',
          fromPersonId: 'sam',
          toPersonId: 'self',
          amountMinor: 120000,
          currencyCode: 'INR',
          note: 'UPI',
          settledAt: '2026-12-21T09:00:00.000Z',
        },
      ],
    });

    expect(csv).toContain('Trip,Type,Date,Item,Category,Currency,Amount,Paid By,Split Mode,Split Breakdown');
    expect(csv).toContain('"Shack Dinner, Drinks"');
    expect(csv).toContain('You: 1200; Sam: 1200');
    expect(csv).toContain('Settlement,2026-12-21,UPI,Transfer,INR,1200,Sam,direct,To You');
  });
});
