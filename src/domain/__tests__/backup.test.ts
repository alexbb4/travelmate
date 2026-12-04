import { parseBackupPayload, serializeBackupPayload } from '../backup';

describe('backup serialization & validation', () => {
  test('round-trips a full backup snapshot preserving upiId and receiptUri', () => {
    const raw = serializeBackupPayload({
      exportedAt: '2026-12-05T00:00:00.000Z',
      appSettings: {
        themeMode: 'dark',
        defaultCurrency: 'INR',
        ownerPersonId: 'self',
        scrapbookViewMode: 'masonry',
        onboardingCompleted: true,
      },
      people: [
        {
          id: 'self',
          name: 'Sam',
          phone: null,
          email: null,
          upiId: 'sam@okicici',
          avatarColor: '#059669',
          isSelf: true,
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      trips: [
        {
          id: 't1',
          title: 'Coorg Trip',
          emoji: '🏔️',
          startDate: null,
          endDate: null,
          defaultCurrency: 'INR',
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      tripMembers: [{ tripId: 't1', personId: 'self' }],
      expenses: [
        {
          id: 'e1',
          tripId: 't1',
          title: 'Dinner',
          category: 'Food',
          amountMinor: 150000,
          currencyCode: 'INR',
          paidByPersonId: 'self',
          splitMode: 'equal',
          receiptUri: 'data:image/jpeg;base64,ABC',
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      expenseSplits: [{ expenseId: 'e1', personId: 'self', shareMinor: 150000, percentageBp: null }],
      settlements: [],
      scrapbookEntries: [],
      reminders: [],
    });

    const parsed = parseBackupPayload(raw);
    expect(parsed.people[0].upiId).toBe('sam@okicici');
    expect(parsed.expenses[0].receiptUri).toBe('data:image/jpeg;base64,ABC');
    expect(parsed.trips[0].title).toBe('Coorg Trip');
  });

  test('rejects invalid JSON or unrecognized backup files', () => {
    expect(() => parseBackupPayload('{bad json')).toThrow('not valid JSON');
    expect(() => parseBackupPayload('{"version":2}')).toThrow('Unsupported');
    expect(() => parseBackupPayload('{"version":1,"appName":"Travelmate"}')).toThrow('missing');
  });
});
