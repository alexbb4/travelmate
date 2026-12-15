import type { SplitMode } from './splits';

export interface ExpenseSplitRecord {
  personId: string;
  shareMinor: number;
  percentageBp?: number | null;
}

export interface ExpenseRecord {
  id: string;
  tripId: string;
  title: string;
  category: string;
  amountMinor: number;
  currencyCode: string;
  paidByPersonId: string;
  splitMode: SplitMode;
  receiptUri?: string | null;
  scrapbookEntryId?: string | null;
  createdAt: string;
  splits: ExpenseSplitRecord[];
}

export interface SettlementRecord {
  id: string;
  tripId: string;
  fromPersonId: string;
  toPersonId: string;
  amountMinor: number;
  currencyCode: string;
  note?: string | null;
  settledAt: string;
}

export interface SuggestedTransfer {
  fromPersonId: string;
  toPersonId: string;
  amountMinor: number;
  currencyCode: string;
}

export interface CurrencySummary {
  currencyCode: string;
  totalSpendMinor: number;
  expenseCount: number;
  balancesByPerson: Record<string, number>;
  paidByPerson: Record<string, number>;
  shareByPerson: Record<string, number>;
  settledNetByPerson: Record<string, number>;
  ownerNetMinor: number;
  transfers: SuggestedTransfer[];
  isSettled: boolean;
}

/**
 * Computes per-currency consolidated trip summaries with zero FX conversion.
 * Positive balance = person is owed money; negative balance = person owes money.
 * Recorded "Mark Paid" settlements adjust balances without inflating totalSpendMinor.
 */
export function summarizeTripByCurrency(params: {
  expenses: ExpenseRecord[];
  settlements: SettlementRecord[];
  memberIds: string[];
  ownerPersonId: string;
}): CurrencySummary[] {
  const { expenses, settlements, memberIds, ownerPersonId } = params;

  const currencies = new Set<string>();
  for (const e of expenses) currencies.add(e.currencyCode.toUpperCase());
  for (const s of settlements) currencies.add(s.currencyCode.toUpperCase());

  const summaries: CurrencySummary[] = [];

  for (const currencyCode of Array.from(currencies).sort()) {
    const balances: Record<string, number> = {};
    const paidByPerson: Record<string, number> = {};
    const shareByPerson: Record<string, number> = {};
    const settledNetByPerson: Record<string, number> = {};
    for (const id of memberIds) {
      balances[id] = 0;
      paidByPerson[id] = 0;
      shareByPerson[id] = 0;
      settledNetByPerson[id] = 0;
    }

    let totalSpendMinor = 0;
    let expenseCount = 0;

    for (const expense of expenses) {
      if (expense.currencyCode.toUpperCase() !== currencyCode) continue;
      totalSpendMinor += expense.amountMinor;
      expenseCount += 1;

      paidByPerson[expense.paidByPersonId] =
        (paidByPerson[expense.paidByPersonId] ?? 0) + expense.amountMinor;
      balances[expense.paidByPersonId] =
        (balances[expense.paidByPersonId] ?? 0) + expense.amountMinor;

      for (const split of expense.splits) {
        shareByPerson[split.personId] =
          (shareByPerson[split.personId] ?? 0) + split.shareMinor;
        balances[split.personId] =
          (balances[split.personId] ?? 0) - split.shareMinor;
      }
    }

    for (const settlement of settlements) {
      if (settlement.currencyCode.toUpperCase() !== currencyCode) continue;
      settledNetByPerson[settlement.fromPersonId] =
        (settledNetByPerson[settlement.fromPersonId] ?? 0) + settlement.amountMinor;
      settledNetByPerson[settlement.toPersonId] =
        (settledNetByPerson[settlement.toPersonId] ?? 0) - settlement.amountMinor;
      balances[settlement.fromPersonId] =
        (balances[settlement.fromPersonId] ?? 0) + settlement.amountMinor;
      balances[settlement.toPersonId] =
        (balances[settlement.toPersonId] ?? 0) - settlement.amountMinor;
    }

    const transfers = minimizeTransfers(balances, currencyCode);

    summaries.push({
      currencyCode,
      totalSpendMinor,
      expenseCount,
      balancesByPerson: balances,
      paidByPerson,
      shareByPerson,
      settledNetByPerson,
      ownerNetMinor: balances[ownerPersonId] ?? 0,
      transfers,
      isSettled: transfers.length === 0,
    });
  }

  return summaries;
}

/**
 * Greedy min-cash-flow transfer reduction for a single currency.
 */
export function minimizeTransfers(
  balancesByPerson: Record<string, number>,
  currencyCode: string
): SuggestedTransfer[] {
  const debtors: { personId: string; amount: number }[] = [];
  const creditors: { personId: string; amount: number }[] = [];

  for (const [personId, balance] of Object.entries(balancesByPerson)) {
    if (balance < 0) {
      debtors.push({ personId, amount: -balance });
    } else if (balance > 0) {
      creditors.push({ personId, amount: balance });
    }
  }

  debtors.sort((a, b) => b.amount - a.amount || a.personId.localeCompare(b.personId));
  creditors.sort((a, b) => b.amount - a.amount || a.personId.localeCompare(b.personId));

  const transfers: SuggestedTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const settleAmount = Math.min(debtor.amount, creditor.amount);

    if (settleAmount > 0) {
      transfers.push({
        fromPersonId: debtor.personId,
        toPersonId: creditor.personId,
        amountMinor: settleAmount,
        currencyCode,
      });
    }

    debtor.amount -= settleAmount;
    creditor.amount -= settleAmount;

    if (debtor.amount === 0) i += 1;
    if (creditor.amount === 0) j += 1;
  }

  return transfers;
}
