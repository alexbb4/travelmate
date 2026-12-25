import { filterExpenses, groupExpensesByDay } from '../billsFilter';
import type { ExpenseRecord } from '../settlement';

const sample: ExpenseRecord[] = [
  {
    id: 'e1',
    tripId: 't1',
    title: 'Beach Shack Dinner',
    category: 'Food',
    amountMinor: 240000,
    currencyCode: 'INR',
    paidByPersonId: 'self',
    splitMode: 'equal',
    createdAt: '2026-12-22T20:00:00.000Z',
    splits: [],
  },
  {
    id: 'e2',
    tripId: 't1',
    title: 'Cab to Beach',
    category: 'Ride',
    amountMinor: 85000,
    currencyCode: 'INR',
    paidByPersonId: 'self',
    splitMode: 'equal',
    createdAt: '2026-12-22T14:00:00.000Z',
    splits: [],
  },
  {
    id: 'e3',
    tripId: 't1',
    title: 'Coastal Cafe',
    category: 'Food',
    amountMinor: 147000,
    currencyCode: 'INR',
    paidByPersonId: 'sam',
    splitMode: 'equal',
    createdAt: '2026-12-21T10:00:00.000Z',
    splits: [],
  },
];

describe('billsFilter', () => {
  test('filters by search query and category', () => {
    expect(filterExpenses(sample, { category: 'Food' }).map((e) => e.id)).toEqual(['e1', 'e3']);
    expect(filterExpenses(sample, { query: 'cab' }).map((e) => e.id)).toEqual(['e2']);
    expect(filterExpenses(sample, { category: 'Food', query: 'cafe' }).map((e) => e.id)).toEqual(['e3']);
  });

  test('groups bills by day descending with accurate currency totals', () => {
    const groups = groupExpensesByDay(sample);
    expect(groups).toHaveLength(2);
    expect(groups[0].dateKey).toBe('2026-12-22');
    expect(groups[0].totalByCurrency.INR).toBe(325000);
    expect(groups[0].expenses).toHaveLength(2);
    expect(groups[1].dateKey).toBe('2026-12-21');
    expect(groups[1].totalByCurrency.INR).toBe(147000);
  });
});
