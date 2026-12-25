import type { ExpenseRecord } from './settlement';

export interface BillDayGroup {
  dateKey: string;
  label: string;
  totalByCurrency: Record<string, number>;
  expenses: ExpenseRecord[];
}

export function filterExpenses(
  expenses: ExpenseRecord[],
  options: { query?: string; category?: string }
): ExpenseRecord[] {
  const q = (options.query ?? '').trim().toLowerCase();
  const cat = options.category && options.category !== 'All' ? options.category : null;

  return expenses.filter((exp) => {
    if (cat && exp.category !== cat) return false;
    if (!q) return true;
    return (
      exp.title.toLowerCase().includes(q) ||
      exp.category.toLowerCase().includes(q)
    );
  });
}

function formatDayLabel(dateKey: string): string {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateKey;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime())) return dateKey;
  return d
    .toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    .toUpperCase();
}

export function groupExpensesByDay(expenses: ExpenseRecord[]): BillDayGroup[] {
  const byKey = new Map<string, BillDayGroup>();
  for (const exp of expenses) {
    const dateKey = (exp.createdAt ?? '').slice(0, 10) || 'Undated';
    let grp = byKey.get(dateKey);
    if (!grp) {
      grp = {
        dateKey,
        label: formatDayLabel(dateKey),
        totalByCurrency: {},
        expenses: [],
      };
      byKey.set(dateKey, grp);
    }
    grp.expenses.push(exp);
    grp.totalByCurrency[exp.currencyCode] =
      (grp.totalByCurrency[exp.currencyCode] ?? 0) + exp.amountMinor;
  }
  return Array.from(byKey.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey));
}
