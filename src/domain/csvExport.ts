import { fromMinorUnits } from './currency';
import type { ExpenseRecord, SettlementRecord } from './settlement';

export function escapeCsvCell(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export interface TripBillsCsvInput {
  tripTitle: string;
  expenses: ExpenseRecord[];
  settlements: SettlementRecord[];
  peopleById: Record<string, { name: string }>;
}

/**
 * Generates an Excel / Google Sheets compatible CSV string containing all
 * itemized trip expenses (with per-person splits) and recorded settlements.
 */
export function buildTripBillsCsv(input: TripBillsCsvInput): string {
  const nameOf = (id: string) => input.peopleById[id]?.name ?? id;
  const rows: string[] = [];

  rows.push(
    ['Trip', 'Type', 'Date', 'Item', 'Category', 'Currency', 'Amount', 'Paid By', 'Split Mode', 'Split Breakdown']
      .map(escapeCsvCell)
      .join(',')
  );

  for (const exp of input.expenses) {
    const date = (exp.createdAt ?? '').slice(0, 10);
    const amount = fromMinorUnits(exp.amountMinor, exp.currencyCode);
    const splits = (exp.splits ?? [])
      .map((s) => `${nameOf(s.personId)}: ${fromMinorUnits(s.shareMinor, exp.currencyCode)}`)
      .join('; ');

    rows.push(
      [
        input.tripTitle,
        'Expense',
        date,
        exp.title,
        exp.category,
        exp.currencyCode,
        amount,
        nameOf(exp.paidByPersonId),
        exp.splitMode,
        splits,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  for (const st of input.settlements) {
    const date = (st.settledAt ?? '').slice(0, 10);
    const amount = fromMinorUnits(st.amountMinor, st.currencyCode);
    rows.push(
      [
        input.tripTitle,
        'Settlement',
        date,
        st.note ?? 'Settlement',
        'Transfer',
        st.currencyCode,
        amount,
        nameOf(st.fromPersonId),
        'direct',
        `To ${nameOf(st.toPersonId)}`,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return rows.join('\n');
}
