export type SplitMode = 'equal' | 'exact' | 'percent';

/**
 * Splits `totalMinor` equally across `memberIds`, assigning any indivisible
 * remainder (+1 minor unit each) deterministically in `memberIds` order.
 */
export function computeEqualSplit(
  totalMinor: number,
  memberIds: string[]
): Record<string, number> {
  if (!Number.isInteger(totalMinor) || totalMinor < 0) {
    throw new Error('totalMinor must be a non-negative integer');
  }
  const uniqueIds = Array.from(new Set(memberIds));
  if (uniqueIds.length === 0) {
    throw new Error('At least one member must be selected for splitting');
  }

  const count = uniqueIds.length;
  const base = Math.floor(totalMinor / count);
  const remainder = totalMinor % count;

  const result: Record<string, number> = {};
  uniqueIds.forEach((id, index) => {
    result[id] = base + (index < remainder ? 1 : 0);
  });
  return result;
}

/**
 * Validates exact integer minor-unit shares sum strictly to `totalMinor`.
 */
export function validateExactSplit(
  totalMinor: number,
  sharesByMember: Record<string, number>
): Record<string, number> {
  if (!Number.isInteger(totalMinor) || totalMinor < 0) {
    throw new Error('totalMinor must be a non-negative integer');
  }

  const entries = Object.entries(sharesByMember);
  if (entries.length === 0) {
    throw new Error('Exact split requires at least one member');
  }

  let sum = 0;
  const sanitized: Record<string, number> = {};
  for (const [memberId, share] of entries) {
    if (!Number.isInteger(share) || share < 0) {
      throw new Error(`Invalid share for ${memberId}: must be a non-negative integer`);
    }
    sanitized[memberId] = share;
    sum += share;
  }

  if (sum !== totalMinor) {
    throw new Error(`Exact split sum (${sum}) does not match expense total (${totalMinor})`);
  }

  return sanitized;
}

/**
 * Splits `totalMinor` by basis points (100.00% === 10000 bp) using Hamilton's
 * largest-remainder method so `sum(shares) === totalMinor` always holds.
 */
export function computePercentSplit(
  totalMinor: number,
  basisPointsByMember: Record<string, number>,
  memberOrder?: string[]
): Record<string, number> {
  if (!Number.isInteger(totalMinor) || totalMinor < 0) {
    throw new Error('totalMinor must be a non-negative integer');
  }

  const orderedIds = memberOrder
    ? memberOrder.filter((id) => id in basisPointsByMember)
    : Object.keys(basisPointsByMember);

  if (orderedIds.length === 0) {
    throw new Error('Percent split requires at least one member');
  }

  let totalBp = 0;
  for (const id of orderedIds) {
    const bp = basisPointsByMember[id];
    if (!Number.isInteger(bp) || bp < 0) {
      throw new Error(`Invalid percentage for ${id}`);
    }
    totalBp += bp;
  }

  if (totalBp !== 10000) {
    throw new Error(`Percentages must sum to 100% (got ${(totalBp / 100).toFixed(2)}%)`);
  }

  const quotas = orderedIds.map((id, idx) => {
    const numerator = totalMinor * basisPointsByMember[id];
    return {
      id,
      idx,
      floorShare: Math.floor(numerator / 10000),
      remainder: numerator % 10000,
    };
  });

  const allocated = quotas.reduce((acc, q) => acc + q.floorShare, 0);
  let remaining = totalMinor - allocated;

  const byRemainder = [...quotas].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    return a.idx - b.idx;
  });

  const result: Record<string, number> = {};
  for (const q of quotas) {
    result[q.id] = q.floorShare;
  }
  for (let i = 0; i < remaining; i += 1) {
    result[byRemainder[i].id] += 1;
  }

  return result;
}
