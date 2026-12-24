import { formatMinorAmount } from './currency';
import type { CurrencySummary, ExpenseRecord, SettlementRecord } from './settlement';
import { getMemberBreakdown } from './tripReconcile';

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface PdfRecapInput {
  tripTitle: string;
  tripEmoji?: string;
  dateLabel?: string;
  summaries: CurrencySummary[];
  expenses: ExpenseRecord[];
  settlements: SettlementRecord[];
  peopleById: Record<string, { name: string }>;
  linkedSnaps: {
    title: string;
    locationLabel?: string | null;
    caption?: string | null;
    imageUri?: string | null;
    createdAt: string;
    isFavorite?: boolean;
  }[];
  /** Optional pre-selected highlight snaps (e.g. with inline data URIs for expo-print). */
  highlightSnaps?: PdfRecapInput['linkedSnaps'];
  includePhotos?: boolean;
}

/**
 * Picks up to `maxCount` trip highlight snaps for PDF export:
 * prioritizes favorites (newest first), otherwise selects random snaps with photos.
 */
export function selectPdfHighlightSnaps<
  T extends { imageUri?: string | null; isFavorite?: boolean; createdAt: string },
>(snaps: T[], maxCount = 3): T[] {
  const withPhotos = snaps.filter((s) => Boolean(s.imageUri && s.imageUri.trim()));
  if (withPhotos.length === 0) return [];

  const favorites = withPhotos
    .filter((s) => s.isFavorite)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  if (favorites.length > 0) {
    return favorites.slice(0, maxCount);
  }

  if (withPhotos.length <= maxCount) {
    return withPhotos;
  }

  const shuffled = [...withPhotos];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, maxCount);
}

/** Generates a self-contained printable HTML document for trip PDF export. */
export function buildTripRecapHtml(input: PdfRecapInput): string {
  const nameOf = (id: string) => escapeHtml(input.peopleById[id]?.name ?? id);
  const title = escapeHtml(input.tripTitle);
  const emoji = escapeHtml(input.tripEmoji ?? '🧳');
  const dates = escapeHtml(input.dateLabel || 'Ongoing trip');

  const currencySections =
    input.summaries.length === 0
      ? '<p class="muted">No expenses logged yet.</p>'
      : input.summaries
          .map((summary) => {
            const total = formatMinorAmount(summary.totalSpendMinor, summary.currencyCode);
            const transfers =
              summary.transfers.length === 0
                ? '<li>All settled ✓</li>'
                : summary.transfers
                    .map(
                      (t) =>
                        `<li><strong>${nameOf(t.fromPersonId)}</strong> → <strong>${nameOf(
                          t.toPersonId
                        )}</strong>: ${escapeHtml(
                          formatMinorAmount(t.amountMinor, t.currencyCode)
                        )}</li>`
                    )
                    .join('');

            const orderedIds = Array.from(
              new Set([
                ...Object.keys(summary.paidByPerson),
                ...Object.keys(summary.shareByPerson),
                ...Object.keys(summary.settledNetByPerson),
              ])
            );
            const breakdown = getMemberBreakdown(summary, orderedIds)
              .map((row) => {
                const netLabel =
                  row.netMinor === 0
                    ? 'Settled'
                    : formatMinorAmount(row.netMinor, summary.currencyCode, { signed: true });
                return `<tr>
                  <td>${nameOf(row.personId)}</td>
                  <td>${escapeHtml(formatMinorAmount(row.paidMinor, summary.currencyCode))}</td>
                  <td>${escapeHtml(formatMinorAmount(row.shareMinor, summary.currencyCode))}</td>
                  <td><strong>${escapeHtml(netLabel)}</strong></td>
                </tr>`;
              })
              .join('');

            return `
              <div class="card">
                <div class="rowBetween">
                  <h3>${escapeHtml(summary.currencyCode)} Summary</h3>
                  <strong>Total: ${escapeHtml(total)}</strong>
                </div>
                <p class="label">Who Pays Whom</p>
                <ul>${transfers}</ul>
                <table>
                  <thead><tr><th>Person</th><th>Paid</th><th>Share</th><th>Net</th></tr></thead>
                  <tbody>${breakdown}</tbody>
                </table>
              </div>
            `;
          })
          .join('');

  const expenseRows =
    input.expenses.length === 0
      ? '<tr><td colspan="4" class="muted">No expenses logged.</td></tr>'
      : input.expenses
          .map((e) => {
            const amt = formatMinorAmount(e.amountMinor, e.currencyCode);
            const receiptTag = e.receiptUri ? ' [Receipt]' : '';
            return `<tr>
              <td>${escapeHtml(e.title)}${escapeHtml(receiptTag)}</td>
              <td>${escapeHtml(e.category)}</td>
              <td>${nameOf(e.paidByPersonId)}</td>
              <td><strong>${escapeHtml(amt)}</strong></td>
            </tr>`;
          })
          .join('');

  const totalSnaps = input.linkedSnaps.length;
  const shownSnaps = input.includePhotos
    ? input.highlightSnaps ?? selectPdfHighlightSnaps(input.linkedSnaps, 3)
    : input.linkedSnaps.slice(0, 6);

  const snapsHeading =
    totalSnaps === 0
      ? 'Trip Highlights (0)'
      : shownSnaps.length < totalSnaps
      ? `Trip Highlights (showing ${shownSnaps.length} of ${totalSnaps})`
      : `Trip Highlights (${shownSnaps.length})`;

  const snapRows =
    totalSnaps === 0
      ? '<p class="muted">No Scrapbook snaps linked to this trip yet.</p>'
      : input.includePhotos
      ? shownSnaps.length === 0
        ? `<p class="muted">${totalSnaps} ${
            totalSnaps === 1 ? 'memory' : 'memories'
          } linked (no photos attached).</p>`
        : `<div class="snapGrid">${shownSnaps
            .map(
              (s) =>
                `<div class="snapCard">${
                  s.imageUri
                    ? `<img src="${escapeHtml(s.imageUri)}" alt="${escapeHtml(s.title)}" />`
                    : ''
                }<div class="snapBody"><strong>${escapeHtml(s.title)}</strong>${
                  s.isFavorite ? ' ★' : ''
                }${
                  s.locationLabel ? `<div class="muted">📍 ${escapeHtml(s.locationLabel)}</div>` : ''
                }${
                  s.caption ? `<div class="snapCap">${escapeHtml(s.caption)}</div>` : ''
                }</div></div>`
            )
            .join('')}</div>`
      : `<ul>${shownSnaps
          .map(
            (s) =>
              `<li>${escapeHtml(s.title)}${
                s.locationLabel ? ` — ${escapeHtml(s.locationLabel)}` : ''
              }</li>`
          )
          .join('')}</ul>`;

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #18181b; padding: 24px; line-height: 1.45; }
    h1 { margin: 0 0 4px; font-size: 22px; }
    .sub { color: #71717a; font-size: 12px; margin-bottom: 18px; }
    .card { border: 1px solid #e4e4e7; border-radius: 12px; padding: 14px; margin-bottom: 14px; }
    .rowBetween { display: flex; justify-content: space-between; align-items: center; }
    .label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #71717a; font-weight: 700; margin: 10px 0 4px; }
    .muted { color: #71717a; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
    th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #f4f4f5; }
    th { color: #52525b; font-size: 11px; text-transform: uppercase; }
    ul { margin: 4px 0 8px 18px; padding: 0; font-size: 13px; }
    .snapGrid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 8px; }
    .snapCard { border: 1px solid #e4e4e7; border-radius: 10px; overflow: hidden; break-inside: avoid; }
    .snapCard img { width: 100%; height: 120px; object-fit: cover; display: block; }
    .snapBody { padding: 8px; font-size: 11.5px; }
    .snapCap { color: #52525b; font-size: 10.5px; margin-top: 3px; }
  </style>
</head>
<body>
  <h1>${emoji} ${title}</h1>
  <div class="sub">${dates} • Travelmate Trip Recap</div>
  ${currencySections}
  <div class="card">
    <h3>Expenses (${input.expenses.length})</h3>
    <table>
      <thead><tr><th>Item</th><th>Category</th><th>Paid By</th><th>Amount</th></tr></thead>
      <tbody>${expenseRows}</tbody>
    </table>
  </div>
  <div class="card">
    <h3>${snapsHeading}</h3>
    ${snapRows}
  </div>
</body>
</html>`;
}
