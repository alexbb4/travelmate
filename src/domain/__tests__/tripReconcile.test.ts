import { summarizeTripByCurrency, type ExpenseRecord } from '../settlement';
import {
  getMemberBreakdown,
  reconcileAddedMembers,
  reconcileRemovedMembers,
  reconcileTripExpenses,
} from '../tripReconcile';

describe('tripReconcile', () => {
  const sampleExpenses: ExpenseRecord[] = [
    {
      id: 'e1',
      tripId: 't1',
      title: 'Hotel',
      category: 'Stay',
      amountMinor: 300000, // ₹3,000
      currencyCode: 'INR',
      paidByPersonId: 'self',
      splitMode: 'equal',
      createdAt: '2026-12-01T10:00:00Z',
      splits: [
        { personId: 'self', shareMinor: 100000 },
        { personId: 'sam', shareMinor: 100000 },
        { personId: 'priya', shareMinor: 100000 },
      ],
    },
    {
      id: 'e2',
      tripId: 't1',
      title: 'Custom Dinner',
      category: 'Food',
      amountMinor: 100000, // ₹1,000
      currencyCode: 'INR',
      paidByPersonId: 'sam',
      splitMode: 'exact',
      createdAt: '2026-12-01T20:00:00Z',
      splits: [
        { personId: 'self', shareMinor: 20000 },
        { personId: 'sam', shareMinor: 50000 },
        { personId: 'priya', shareMinor: 30000 },
      ],
    },
  ];

  it('includes added member in existing equal bills while keeping exact bills untouched', () => {
    const updated = reconcileAddedMembers(sampleExpenses, ['rohan'], 'include_equal');
    expect(updated[0].splits).toHaveLength(4);
    expect(updated[0].splits.map((s) => s.shareMinor)).toEqual([75000, 75000, 75000, 75000]);
    expect(updated[1].splits).toHaveLength(3);
  });

  it('resplits equal and exact bills proportionally when a member is removed', () => {
    const updated = reconcileRemovedMembers(sampleExpenses, ['priya'], 'resplit_remaining');
    expect(updated[0].splits).toEqual([
      { personId: 'self', shareMinor: 150000, percentageBp: null },
      { personId: 'sam', shareMinor: 150000, percentageBp: null },
    ]);
    // 200:500 = 2:5 of 100,000 -> 28,571 and 71,429
    const exactSum = updated[1].splits.reduce((a, b) => a + b.shareMinor, 0);
    expect(exactSum).toBe(100000);
    expect(updated[1].splits.map((s) => s.personId)).toEqual(['self', 'sam']);
  });

  it('keeps existing splits as-is when requested and preserves historical balances', () => {
    const updated = reconcileTripExpenses({
      expenses: sampleExpenses,
      addedPersonIds: [],
      removedPersonIds: ['priya'],
      addStrategy: 'future_only',
      removeStrategy: 'keep_as_is',
    });
    const [summary] = summarizeTripByCurrency({
      expenses: updated,
      settlements: [],
      memberIds: ['self', 'sam'],
      ownerPersonId: 'self',
    });
    expect(summary.balancesByPerson.priya).toBe(-130000);

    const breakdown = getMemberBreakdown(summary, ['self', 'sam']);
    const netSum = breakdown.reduce((acc, r) => acc + r.netMinor, 0);
    expect(netSum).toBe(0);
    expect(breakdown.find((b) => b.personId === 'self')).toEqual({
      personId: 'self',
      paidMinor: 300000,
      shareMinor: 120000,
      settledNetMinor: 0,
      netMinor: 180000,
    });
  });
});
