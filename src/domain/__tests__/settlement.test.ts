import { summarizeTripByCurrency, type ExpenseRecord, type SettlementRecord } from '../settlement';

describe('settlement', () => {
  const baseExpenses: ExpenseRecord[] = [
    {
      id: 'e1',
      tripId: 't1',
      title: 'Scooter Rental',
      category: 'Ride',
      amountMinor: 120000,
      currencyCode: 'INR',
      paidByPersonId: 'alex',
      splitMode: 'equal',
      createdAt: '2026-11-22T10:00:00Z',
      splits: [
        { personId: 'alex', shareMinor: 60000 },
        { personId: 'sam', shareMinor: 60000 },
      ],
    },
    {
      id: 'e2',
      tripId: 't1',
      title: 'Villa Dinner',
      category: 'Food',
      amountMinor: 360000,
      currencyCode: 'INR',
      paidByPersonId: 'alex',
      splitMode: 'equal',
      createdAt: '2026-11-22T20:00:00Z',
      splits: [
        { personId: 'alex', shareMinor: 120000 },
        { personId: 'sam', shareMinor: 120000 },
        { personId: 'priya', shareMinor: 120000 },
      ],
    },
  ];

  it('computes minimal transfers and owner net balance', () => {
    const [inr] = summarizeTripByCurrency({
      expenses: baseExpenses,
      settlements: [],
      memberIds: ['alex', 'sam', 'priya'],
      ownerPersonId: 'alex',
    });

    expect(inr.totalSpendMinor).toBe(480000);
    expect(inr.ownerNetMinor).toBe(300000); // Sam owes 1800, Priya owes 1200
    expect(inr.isSettled).toBe(false);
    expect(inr.transfers).toEqual([
      { fromPersonId: 'sam', toPersonId: 'alex', amountMinor: 180000, currencyCode: 'INR' },
      { fromPersonId: 'priya', toPersonId: 'alex', amountMinor: 120000, currencyCode: 'INR' },
    ]);
  });

  it('reduces balances without changing total spend when Mark Paid is recorded', () => {
    const settlements: SettlementRecord[] = [
      {
        id: 's1',
        tripId: 't1',
        fromPersonId: 'sam',
        toPersonId: 'alex',
        amountMinor: 180000,
        currencyCode: 'INR',
        settledAt: '2026-11-23T09:00:00Z',
      },
    ];

    const [inr] = summarizeTripByCurrency({
      expenses: baseExpenses,
      settlements,
      memberIds: ['alex', 'sam', 'priya'],
      ownerPersonId: 'alex',
    });

    expect(inr.totalSpendMinor).toBe(480000);
    expect(inr.ownerNetMinor).toBe(120000);
    expect(inr.transfers).toEqual([
      { fromPersonId: 'priya', toPersonId: 'alex', amountMinor: 120000, currencyCode: 'INR' },
    ]);
  });

  it('keeps mixed currencies strictly separated with zero FX conversion', () => {
    const mixed: ExpenseRecord[] = [
      ...baseExpenses,
      {
        id: 'e3',
        tripId: 't1',
        title: 'Airport Taxi',
        category: 'Ride',
        amountMinor: 90000,
        currencyCode: 'THB',
        paidByPersonId: 'sam',
        splitMode: 'equal',
        createdAt: '2026-11-23T12:00:00Z',
        splits: [
          { personId: 'alex', shareMinor: 30000 },
          { personId: 'sam', shareMinor: 30000 },
          { personId: 'priya', shareMinor: 30000 },
        ],
      },
    ];

    const summaries = summarizeTripByCurrency({
      expenses: mixed,
      settlements: [],
      memberIds: ['alex', 'sam', 'priya'],
      ownerPersonId: 'alex',
    });

    expect(summaries.map((s) => s.currencyCode)).toEqual(['INR', 'THB']);
    expect(summaries[1].totalSpendMinor).toBe(90000);
    expect(summaries[1].transfers).toEqual([
      { fromPersonId: 'alex', toPersonId: 'sam', amountMinor: 30000, currencyCode: 'THB' },
      { fromPersonId: 'priya', toPersonId: 'sam', amountMinor: 30000, currencyCode: 'THB' },
    ]);
  });
});
