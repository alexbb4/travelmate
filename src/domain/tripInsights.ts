import type { ExpenseRecord } from './settlement';

export type VibeTagId = 'food' | 'view' | 'transit' | 'stay' | 'night';

export const VIBE_TAGS: { id: VibeTagId; label: string; emoji: string }[] = [
  { id: 'food', label: 'Food', emoji: '☕' },
  { id: 'view', label: 'View', emoji: '🌄' },
  { id: 'transit', label: 'Transit', emoji: '🚆' },
  { id: 'stay', label: 'Stay', emoji: '🏡' },
  { id: 'night', label: 'Night', emoji: '🎉' },
];

export const PACKING_TEMPLATES: Record<
  'docs' | 'beach' | 'trek',
  { label: string; emoji: string; items: string[] }
> = {
  docs: {
    label: 'Flight & Docs',
    emoji: '✈️',
    items: ['Passport / ID Proof', 'Boarding Pass & Tickets', 'Power Bank & Cable', 'Universal Adapter'],
  },
  beach: {
    label: 'Beach',
    emoji: '🏖️',
    items: ['Sunscreen SPF 50', 'Sunglasses', 'Swimwear & Flip-Flops', 'Quick-Dry Towel'],
  },
  trek: {
    label: 'Hills & Trek',
    emoji: '🏔️',
    items: ['Rain Jacket / Poncho', 'Warm Fleece Layer', 'Trekking Shoes & Socks', 'First-Aid & Water Bottle'],
  },
};

export interface BudgetStatus {
  capMinor: number;
  spentMinor: number;
  remainingMinor: number;
  percentUsed: number;
  tone: 'healthy' | 'warning' | 'over';
  dailyAvgMinor: number;
}

/** Computes budget utilization, tone, remaining balance, and daily average spend. */
export function computeBudgetStatus(
  capMinor: number,
  spentMinor: number,
  tripDays = 1
): BudgetStatus {
  const safeCap = Math.max(1, capMinor);
  const ratio = spentMinor / safeCap;
  const percentUsed = Math.round(ratio * 100);
  const remainingMinor = capMinor - spentMinor;
  const tone: BudgetStatus['tone'] =
    ratio > 1 ? 'over' : ratio >= 0.8 ? 'warning' : 'healthy';
  const days = Math.max(1, tripDays);
  return {
    capMinor,
    spentMinor,
    remainingMinor,
    percentUsed,
    tone,
    dailyAvgMinor: Math.round(spentMinor / days),
  };
}

export interface CategorySpendSlice {
  category: string;
  amountMinor: number;
  percent: number;
  count: number;
  color: string;
}

const CATEGORY_COLORS: Record<string, string> = {
  Stay: '#10B981',
  Food: '#38BDF8',
  Transport: '#F59E0B',
  Tickets: '#A855F7',
  Shopping: '#FB7185',
  Other: '#94A3B8',
};

/** Groups expenses in a currency into sorted category breakdown slices with percentages. */
export function computeCategorySpend(
  expenses: Pick<ExpenseRecord, 'category' | 'amountMinor' | 'currencyCode'>[],
  currencyCode: string
): CategorySpendSlice[] {
  const filtered = expenses.filter((e) => e.currencyCode === currencyCode && e.amountMinor > 0);
  const total = filtered.reduce((acc, e) => acc + e.amountMinor, 0);
  if (total <= 0) return [];

  const buckets = new Map<string, { amountMinor: number; count: number }>();
  for (const exp of filtered) {
    const key = exp.category?.trim() || 'Other';
    const prev = buckets.get(key) ?? { amountMinor: 0, count: 0 };
    buckets.set(key, {
      amountMinor: prev.amountMinor + exp.amountMinor,
      count: prev.count + 1,
    });
  }

  return Array.from(buckets.entries())
    .map(([category, info]) => ({
      category,
      amountMinor: info.amountMinor,
      percent: Math.max(1, Math.round((info.amountMinor / total) * 100)),
      count: info.count,
      color: CATEGORY_COLORS[category] ?? '#6366F1',
    }))
    .sort((a, b) => b.amountMinor - a.amountMinor);
}

export interface TripPulseSummary {
  memories: number;
  voiceStories: number;
  favorites: number;
  daysSpan: number;
}

/** Computes summary stats for the Scrapbook Trip Pulse ribbon. */
export function computeTripPulse(
  entries: { audioUri?: string | null; isFavorite?: boolean; createdAt: string }[]
): TripPulseSummary {
  if (entries.length === 0) {
    return { memories: 0, voiceStories: 0, favorites: 0, daysSpan: 0 };
  }
  let voiceStories = 0;
  let favorites = 0;
  let minMs = Infinity;
  let maxMs = -Infinity;

  for (const e of entries) {
    if (e.audioUri) voiceStories += 1;
    if (e.isFavorite) favorites += 1;
    const ms = Date.parse(e.createdAt);
    if (Number.isFinite(ms)) {
      if (ms < minMs) minMs = ms;
      if (ms > maxMs) maxMs = ms;
    }
  }

  const daysSpan =
    Number.isFinite(minMs) && Number.isFinite(maxMs)
      ? Math.max(1, Math.round((maxMs - minMs) / 86_400_000) + 1)
      : 1;

  return {
    memories: entries.length,
    voiceStories,
    favorites,
    daysSpan,
  };
}

/** Formats a Date as a local YYYY-MM-DD key. */
export function toLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface TripDateLike {
  id: string;
  title: string;
  emoji: string;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
}

/**
 * Finds the active trip whose startDate..endDate covers `date` (inclusive).
 * If multiple trips overlap today, picks the one with the latest startDate (or createdAt).
 */
export function findActiveTripForDate<T extends TripDateLike>(
  trips: T[],
  date = new Date()
): T | null {
  const todayKey = toLocalDateKey(date);
  const matches = trips.filter((t) => {
    const start = t.startDate?.trim();
    if (!start) return false;
    const end = t.endDate?.trim() || null;
    if (todayKey < start) return false;
    if (end && todayKey > end) return false;
    return true;
  });

  if (matches.length === 0) return null;
  matches.sort((a, b) => {
    const sa = a.startDate ?? '';
    const sb = b.startDate ?? '';
    if (sb !== sa) return sb.localeCompare(sa);
    return b.createdAt.localeCompare(a.createdAt);
  });
  return matches[0];
}
