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
      scrapbookEntries: [
        {
          id: 'sc1',
          tripId: 't1',
          imageUri: 'data:image/jpeg;base64,ONE',
          title: 'Falls Hike',
          caption: 'Slippery rocks',
          locationLabel: 'Coorg',
          markupsJson: '{"strokes":[],"pins":[]}',
          mediaJson: '[{"id":"cover","uri":"data:image/jpeg;base64,ONE","markups":{"strokes":[],"pins":[]}},{"id":"p2","uri":"data:image/jpeg;base64,TWO","markups":{"strokes":[],"pins":[]}}]',
          audioUri: 'data:audio/mp4;base64,AUD',
          audioDurationSec: 14,
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      reminders: [],
    });

    const parsed = parseBackupPayload(raw);
    expect(parsed.people[0].upiId).toBe('sam@okicici');
    expect(parsed.expenses[0].receiptUri).toBe('data:image/jpeg;base64,ABC');
    expect(parsed.trips[0].title).toBe('Coorg Trip');
    expect(parsed.scrapbookEntries[0].audioDurationSec).toBe(14);
    expect(parsed.scrapbookEntries[0].mediaJson).toContain('TWO');
  });

  test('preserves deduped mediaJson (empty imageUri) and trip details on restore', () => {
    const raw = serializeBackupPayload({
      exportedAt: '2026-12-22T00:00:00.000Z',
      appSettings: {
        themeMode: 'light',
        defaultCurrency: 'INR',
        ownerPersonId: 'self',
        scrapbookViewMode: 'masonry',
        onboardingCompleted: true,
      },
      people: [],
      trips: [],
      tripMembers: [],
      expenses: [],
      expenseSplits: [],
      settlements: [],
      scrapbookEntries: [
        {
          id: 'sc_dedup',
          tripId: null,
          imageUri: '',
          title: 'Everyday Walk',
          caption: null,
          locationLabel: null,
          markupsJson: '{"strokes":[],"pins":[]}',
          mediaJson:
            '[{"id":"m1","uri":"data:image/jpeg;base64,ONE","markups":{"strokes":[],"pins":[]}}]',
          createdAt: '2026-12-22T00:00:00.000Z',
        },
      ],
      reminders: [],
      tripPackingItems: [
        { id: 'pk1', tripId: 't1', label: 'Charger', isPacked: true, createdAt: '2026-12-22T00:00:00.000Z' },
      ],
      tripItineraryItems: [
        { id: 'it1', tripId: 't1', dayNumber: 1, timeLabel: '09:00', title: 'Beach', note: null, isDone: false, createdAt: '2026-12-22T00:00:00.000Z' },
      ],
      tripDocs: [
        { id: 'doc1', tripId: 't1', title: 'Flight', docType: 'ticket', referenceCode: 'PNR123', fileUri: 'file://t.pdf', createdAt: '2026-12-22T00:00:00.000Z' },
      ],
    });
    const parsed = parseBackupPayload(raw);
    expect(parsed.scrapbookEntries[0].imageUri).toBe('');
    expect(parsed.scrapbookEntries[0].mediaJson).toContain('ONE');
    expect(parsed.tripPackingItems?.[0].label).toBe('Charger');
    expect(parsed.tripItineraryItems?.[0].title).toBe('Beach');
    expect(parsed.tripDocs?.[0].referenceCode).toBe('PNR123');
  });

  test('rejects invalid JSON or unrecognized backup files', () => {
    expect(() => parseBackupPayload('{bad json')).toThrow('not valid JSON');
    expect(() => parseBackupPayload('{"version":2}')).toThrow('Unsupported');
    expect(() => parseBackupPayload('{"version":1,"appName":"Travelmate"}')).toThrow('missing');
  });
});
