import type { CurrencySummary, ExpenseRecord, ExpenseSplitRecord } from './settlement';
import { computeEqualSplit } from './splits';

export type AddMemberStrategy = 'include_equal' | 'future_only';
export type RemoveMemberStrategy = 'resplit_remaining' | 'keep_as_is';

export interface MemberBreakdownRow {
  personId: string;
  paidMinor: number;
  shareMinor: number;
  settledNetMinor: number;
  netMinor: number;
}

/**
 * Proportionally scales `remaining` split records so their shares sum exactly
 * to `totalMinor` using largest-remainder integer rounding.
 */
function redistributeProportions(
  totalMinor: number,
  remaining: ExpenseSplitRecord[]
): ExpenseSplitRecord[] {
  const weightSum = remaining.reduce((acc, s) => acc + Math.max(0, s.shareMinor), 0);
  if (weightSum <= 0) {
    const equal = computeEqualSplit(
      totalMinor,
      remaining.map((r) => r.personId)
    );
    return remaining.map((r) => ({
      personId: r.personId,
      shareMinor: equal[r.personId],
      percentageBp: null,
    }));
  }

  const quotas = remaining.map((item, idx) => {
    const numerator = totalMinor * Math.max(0, item.shareMinor);
    return {
      item,
      idx,
      floorShare: Math.floor(numerator / weightSum),
      remainder: numerator % weightSum,
    };
  });

  const allocated = quotas.reduce((acc, q) => acc + q.floorShare, 0);
  const leftover = totalMinor - allocated;
  const sorted = [...quotas].sort(
    (a, b) => b.remainder - a.remainder || a.idx - b.idx
  );

  const shareMap: Record<string, number> = {};
  for (const q of quotas) shareMap[q.item.personId] = q.floorShare;
  for (let i = 0; i < leftover; i += 1) {
    shareMap[sorted[i].item.personId] += 1;
  }

  return remaining.map((r) => ({
    personId: r.personId,
    shareMinor: shareMap[r.personId],
    percentageBp: null,
  }));
}

export function reconcileRemovedMembers(
  expenses: ExpenseRecord[],
  removedPersonIds: string[],
  strategy: RemoveMemberStrategy
): ExpenseRecord[] {
  if (strategy === 'keep_as_is' || removedPersonIds.length === 0) {
    return expenses;
  }

  const removedSet = new Set(removedPersonIds);
  return expenses.map((expense) => {
    const remaining = expense.splits.filter((s) => !removedSet.has(s.personId));
    // Untouched if removed members were not in this bill, or no splitters remain
    if (remaining.length === expense.splits.length || remaining.length === 0) {
      return expense;
    }

    if (expense.splitMode === 'equal') {
      const equal = computeEqualSplit(
        expense.amountMinor,
        remaining.map((r) => r.personId)
      );
      return {
        ...expense,
        splits: remaining.map((r) => ({
          personId: r.personId,
          shareMinor: equal[r.personId],
          percentageBp: null,
        })),
      };
    }

    return {
      ...expense,
      splits: redistributeProportions(expense.amountMinor, remaining),
    };
  });
}

export function reconcileAddedMembers(
  expenses: ExpenseRecord[],
  addedPersonIds: string[],
  strategy: AddMemberStrategy
): ExpenseRecord[] {
  if (strategy === 'future_only' || addedPersonIds.length === 0) {
    return expenses;
  }

  return expenses.map((expense) => {
    if (expense.splitMode !== 'equal') {
      return expense;
    }
    const memberIds = Array.from(
      new Set([...expense.splits.map((s) => s.personId), ...addedPersonIds])
    );
    const equal = computeEqualSplit(expense.amountMinor, memberIds);
    return {
      ...expense,
      splits: memberIds.map((personId) => ({
        personId,
        shareMinor: equal[personId],
        percentageBp: null,
      })),
    };
  });
}

export function reconcileTripExpenses(params: {
  expenses: ExpenseRecord[];
  addedPersonIds: string[];
  removedPersonIds: string[];
  addStrategy: AddMemberStrategy;
  removeStrategy: RemoveMemberStrategy;
}): ExpenseRecord[] {
  const afterRemove = reconcileRemovedMembers(
    params.expenses,
    params.removedPersonIds,
    params.removeStrategy
  );
  return reconcileAddedMembers(afterRemove, params.addedPersonIds, params.addStrategy);
}

export function getMemberBreakdown(
  summary: CurrencySummary,
  orderedPersonIds: string[]
): MemberBreakdownRow[] {
  const allIds = Array.from(
    new Set([
      ...orderedPersonIds,
      ...Object.keys(summary.balancesByPerson),
      ...Object.keys(summary.paidByPerson),
      ...Object.keys(summary.shareByPerson),
    ])
  );

  return allIds
    .map((personId) => ({
      personId,
      paidMinor: summary.paidByPerson[personId] ?? 0,
      shareMinor: summary.shareByPerson[personId] ?? 0,
      settledNetMinor: summary.settledNetByPerson[personId] ?? 0,
      netMinor: summary.balancesByPerson[personId] ?? 0,
    }))
    .filter(
      (r) =>
        r.paidMinor !== 0 ||
        r.shareMinor !== 0 ||
        r.settledNetMinor !== 0 ||
        r.netMinor !== 0
    );
}
