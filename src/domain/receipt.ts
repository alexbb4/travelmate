import { formatMinorAmount } from './currency';

export interface ReceiptLineItem {
  id: string;
  dateShort: string;
  title: string;
  amountFormatted: string;
  amountMinor: number;
}

export interface TripReceiptSummary {
  headerCode: string;
  titleUpper: string;
  dateRange: string;
  stopsCount: number;
  distanceKm: number;
  lineItems: ReceiptLineItem[];
  biggestSplurgeTitle: string;
  biggestSplurgeFormatted: string;
  totalFormatted: string;
  perPersonFormatted: string;
  memberCount: number;
  isSettled: boolean;
  barcodeText: string;
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '---';
  const day = String(d.getDate()).padStart(2, '0');
  const mon = d.toLocaleString('en-US', { month: 'short' }).toUpperCase();
  return `${day} ${mon}`;
}

export function buildTripReceiptSummary(input: {
  tripTitle: string;
  currency: string;
  startDate?: string | null;
  endDate?: string | null;
  memberCount: number;
  stopsCount: number;
  distanceKm: number;
  isSettled: boolean;
  expenses: { id: string; title: string; amountMinor: number; createdAt: string }[];
}): TripReceiptSummary {
  const sorted = [...input.expenses].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  let totalMinor = 0;
  let maxExp: { title: string; amountMinor: number } | null = null;

  const lineItems: ReceiptLineItem[] = sorted.map((e) => {
    totalMinor += e.amountMinor;
    if (!maxExp || e.amountMinor > maxExp.amountMinor) {
      maxExp = { title: e.title, amountMinor: e.amountMinor };
    }
    return {
      id: e.id,
      dateShort: formatShortDate(e.createdAt),
      title: e.title.length > 18 ? `${e.title.slice(0, 17)}…` : e.title,
      amountFormatted: formatMinorAmount(e.amountMinor, input.currency),
      amountMinor: e.amountMinor,
    };
  });

  const members = Math.max(1, input.memberCount);
  const perPersonMinor = Math.round(totalMinor / members);

  const code = input.tripTitle
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 3)
    .padEnd(3, 'X');
  const year = (input.startDate ?? sorted[0]?.createdAt ?? new Date().toISOString()).slice(0, 4);

  const dateRange =
    input.startDate && input.endDate
      ? `${input.startDate} → ${input.endDate}`
      : input.startDate || input.endDate || 'RECENT JOURNEY';

  return {
    headerCode: `TM-${code}-${year}`,
    titleUpper: input.tripTitle.toUpperCase(),
    dateRange,
    stopsCount: input.stopsCount,
    distanceKm: Math.round(input.distanceKm),
    lineItems,
    biggestSplurgeTitle: maxExp ? (maxExp as { title: string }).title : 'None yet',
    biggestSplurgeFormatted: maxExp
      ? formatMinorAmount((maxExp as { amountMinor: number }).amountMinor, input.currency)
      : formatMinorAmount(0, input.currency),
    totalFormatted: formatMinorAmount(totalMinor, input.currency),
    perPersonFormatted: formatMinorAmount(perPersonMinor, input.currency),
    memberCount: members,
    isSettled: input.isSettled,
    barcodeText: `TM-${code}-${year}-${String(sorted.length).padStart(2, '0')}`,
  };
}
