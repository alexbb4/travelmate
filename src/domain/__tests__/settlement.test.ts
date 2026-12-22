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

  it('handles 3-way circular payers, partial splits, and partial settlement accurately', () => {
    const circularExpenses: ExpenseRecord[] = [
      {
        id: 'c1',
        tripId: 't_3p',
        title: 'Hotel',
        category: 'Stay',
        amountMinor: 300000, // 3000.00 paid by Alex, equal 1000 each
        currencyCode: 'USD',
        paidByPersonId: 'alex',
        splitMode: 'equal',
        createdAt: '2026-12-01T10:00:00Z',
        splits: [
          { personId: 'alex', shareMinor: 100000 },
          { personId: 'sam', shareMinor: 100000 },
          { personId: 'priya', shareMinor: 100000 },
        ],
      },
      {
        id: 'c2',
        tripId: 't_3p',
        title: 'Cafe',
        category: 'Food',
        amountMinor: 150000, // 1500.00 paid by Sam, split 2-of-3 (Sam & Priya: 750 each)
        currencyCode: 'USD',
        paidByPersonId: 'sam',
        splitMode: 'equal',
        createdAt: '2026-12-01T14:00:00Z',
        splits: [
          { personId: 'sam', shareMinor: 75000 },
          { personId: 'priya', shareMinor: 75000 },
        ],
      },
      {
        id: 'c3',
        tripId: 't_3p',
        title: 'Cab',
        category: 'Ride',
        amountMinor: 90000, // 900.00 paid by Priya, exact split: Alex 500, Sam 200, Priya 200
        currencyCode: 'USD',
        paidByPersonId: 'priya',
        splitMode: 'exact',
        createdAt: '2026-12-01T18:00:00Z',
        splits: [
          { personId: 'alex', shareMinor: 50000 },
          { personId: 'sam', shareMinor: 20000 },
          { personId: 'priya', shareMinor: 20000 },
        ],
      },
    ];

    // Before settlement:
    // Alex: paid 3000 - share (1000 + 500) = +1500
    // Sam: paid 1500 - share (1000 + 750 + 200) = -450
    // Priya: paid 900 - share (1000 + 750 + 200) = -1050
    const [before] = summarizeTripByCurrency({
      expenses: circularExpenses,
      settlements: [],
      memberIds: ['alex', 'sam', 'priya'],
      ownerPersonId: 'alex',
    });

    expect(before.totalSpendMinor).toBe(540000);
    expect(before.balancesByPerson).toEqual({
      alex: 150000,
      sam: -45000,
      priya: -105000,
    });
    expect(
      Object.values(before.balancesByPerson).reduce((a, b) => a + b, 0)
    ).toBe(0);
    expect(before.transfers).toEqual([
      { fromPersonId: 'priya', toPersonId: 'alex', amountMinor: 105000, currencyCode: 'USD' },
      { fromPersonId: 'sam', toPersonId: 'alex', amountMinor: 45000, currencyCode: 'USD' },
    ]);

    // Partial settlement: Priya pays Alex 500.00 first; Sam pays 450.00 in full
    const partialSettlements: SettlementRecord[] = [
      {
        id: 'ps1',
        tripId: 't_3p',
        fromPersonId: 'priya',
        toPersonId: 'alex',
        amountMinor: 50000,
        currencyCode: 'USD',
        settledAt: '2026-12-02T09:00:00Z',
      },
      {
        id: 'ps2',
        tripId: 't_3p',
        fromPersonId: 'sam',
        toPersonId: 'alex',
        amountMinor: 45000,
        currencyCode: 'USD',
        settledAt: '2026-12-02T10:00:00Z',
      },
    ];

    const [afterPartial] = summarizeTripByCurrency({
      expenses: circularExpenses,
      settlements: partialSettlements,
      memberIds: ['alex', 'sam', 'priya'],
      ownerPersonId: 'alex',
    });

    expect(afterPartial.totalSpendMinor).toBe(540000);
    expect(afterPartial.balancesByPerson).toEqual({
      alex: 55000,
      sam: 0,
      priya: -55000,
    });
    expect(afterPartial.transfers).toEqual([
      { fromPersonId: 'priya', toPersonId: 'alex', amountMinor: 55000, currencyCode: 'USD' },
    ]);
  });

  it('recalculates total spend and transfers cleanly after deleting an expense', () => {
    const remaining = baseExpenses.filter((e) => e.id !== 'e2');
    const [inr] = summarizeTripByCurrency({
      expenses: remaining,
      settlements: [],
      memberIds: ['alex', 'sam', 'priya'],
      ownerPersonId: 'alex',
    });

    expect(inr.totalSpendMinor).toBe(120000);
    expect(inr.ownerNetMinor).toBe(60000);
    expect(inr.transfers).toEqual([
      { fromPersonId: 'sam', toPersonId: 'alex', amountMinor: 60000, currencyCode: 'INR' },
    ]);
  });
});
