import { parseMarkupDocument } from './markup';

export type ScrapbookViewMode = 'masonry' | 'timeline' | 'grid' | 'map';

export interface TimelineEntryLike {
  id: string;
  tripId: string | null;
  title: string;
  caption: string | null;
  locationLabel: string | null;
  markupsJson: string;
  createdAt: string;
}

export interface TimelineDateGroup<T extends TimelineEntryLike> {
  key: string;
  label: string;
  items: T[];
}

export function filterScrapbookEntries<T extends TimelineEntryLike>(
  entries: T[],
  options: { tripFilter?: string; query?: string }
): T[] {
  const { tripFilter = 'all', query = '' } = options;
  const q = query.trim().toLowerCase();

  return entries.filter((entry) => {
    if (tripFilter === 'everyday' && entry.tripId !== null) return false;
    if (tripFilter !== 'all' && tripFilter !== 'everyday' && entry.tripId !== tripFilter) {
      return false;
    }

    if (!q) return true;

    const haystacks = [entry.title, entry.caption ?? '', entry.locationLabel ?? ''];
    const doc = parseMarkupDocument(entry.markupsJson);
    for (const pin of doc.pins) {
      haystacks.push(pin.text);
    }

    return haystacks.some((text) => text.toLowerCase().includes(q));
  });
}

function startOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function getDateGroupMeta(
  isoDate: string,
  now: Date = new Date()
): { key: string; label: string; dayNum: string; monthShort: string } {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) {
    return { key: 'unknown', label: 'Undated', dayNum: '--', monthShort: '---' };
  }

  const dayDiff = Math.round(
    (startOfLocalDay(now) - startOfLocalDay(d)) / (1000 * 60 * 60 * 24)
  );
  const dayNum = String(d.getDate()).padStart(2, '0');
  const monthShort = d.toLocaleString('en-US', { month: 'short' }).toUpperCase();

  if (dayDiff === 0) {
    return {
      key: `today-${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`,
      label: `Today • ${d.toLocaleString('en-US', { month: 'short', day: 'numeric' })}`,
      dayNum,
      monthShort,
    };
  }
  if (dayDiff === 1) {
    return {
      key: `yesterday-${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`,
      label: `Yesterday • ${d.toLocaleString('en-US', { month: 'short', day: 'numeric' })}`,
      dayNum,
      monthShort,
    };
  }

  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const label = d.toLocaleString('en-US', {
    month: 'long',
    year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
  return { key, label, dayNum, monthShort };
}

export function groupEntriesByDate<T extends TimelineEntryLike>(
  entries: T[],
  now: Date = new Date()
): TimelineDateGroup<T>[] {
  const groups: TimelineDateGroup<T>[] = [];
  const byKey = new Map<string, TimelineDateGroup<T>>();

  for (const entry of entries) {
    const meta = getDateGroupMeta(entry.createdAt, now);
    let group = byKey.get(meta.key);
    if (!group) {
      group = { key: meta.key, label: meta.label, items: [] };
      byKey.set(meta.key, group);
      groups.push(group);
    }
    group.items.push(entry);
  }

  return groups;
}

export interface MasonryItem<T extends TimelineEntryLike> {
  entry: T;
  tall: boolean;
}

/**
 * Balances items across `columnCount` masonry columns while alternating tall
 * and compact card heights so adjacent tiles create an organic rhythm.
 */
export function distributeMasonryColumns<T extends TimelineEntryLike>(
  entries: T[],
  columnCount: number = 2
): MasonryItem<T>[][] {
  const safeCount = Math.max(1, Math.floor(columnCount));
  const columns: MasonryItem<T>[][] = Array.from({ length: safeCount }, () => []);
  const weights: number[] = Array.from({ length: safeCount }, () => 0);

  entries.forEach((entry, index) => {
    const tall = index % 3 === 0;
    const weight = tall ? 1.45 : 1;

    let minCol = 0;
    for (let c = 1; c < safeCount; c += 1) {
      if (weights[c] < weights[minCol]) {
        minCol = c;
      }
    }

    columns[minCol].push({ entry, tall });
    weights[minCol] += weight;
  });

  return columns;
}

export interface OnThisDayResult<T extends TimelineEntryLike> {
  label: string;
  entries: T[];
}

/**
 * Finds throwback memories matching today's month & day in earlier years.
 * If none exist yet, falls back to same day-of-month in earlier months.
 */
export function findOnThisDayEntries<T extends TimelineEntryLike>(
  entries: T[],
  now: Date = new Date(),
  maxItems = 6
): OnThisDayResult<T> | null {
  const curYear = now.getFullYear();
  const curMonth = now.getMonth();
  const curDay = now.getDate();

  const exactYearMatches = entries.filter((e) => {
    const d = new Date(e.createdAt);
    if (Number.isNaN(d.getTime())) return false;
    return d.getFullYear() < curYear && d.getMonth() === curMonth && d.getDate() === curDay;
  });

  if (exactYearMatches.length > 0) {
    const newestYear = Math.max(...exactYearMatches.map((e) => new Date(e.createdAt).getFullYear()));
    const yearsAgo = Math.max(1, curYear - newestYear);
    return {
      label: yearsAgo === 1 ? 'On This Day • 1 Year Ago' : `On This Day • ${yearsAgo} Years Ago`,
      entries: exactYearMatches.slice(0, maxItems),
    };
  }

  const monthMatches = entries.filter((e) => {
    const d = new Date(e.createdAt);
    if (Number.isNaN(d.getTime())) return false;
    const isEarlierMonth =
      d.getFullYear() < curYear || (d.getFullYear() === curYear && d.getMonth() < curMonth);
    return isEarlierMonth && d.getDate() === curDay;
  });

  if (monthMatches.length > 0) {
    return {
      label: 'On This Day • Earlier',
      entries: monthMatches.slice(0, maxItems),
    };
  }

  return null;
}

export function splitMasonryColumns<T extends TimelineEntryLike>(
  entries: T[]
): { left: MasonryItem<T>[]; right: MasonryItem<T>[] } {
  const [left, right] = distributeMasonryColumns(entries, 2);
  return { left: left ?? [], right: right ?? [] };
}
