import { formatMinorAmount } from './currency';
import type { CurrencySummary } from './settlement';

export interface SharePerson {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
}

function resolveName(peopleMap: Record<string, SharePerson>, personId: string): string {
  return peopleMap[personId]?.name ?? personId;
}

export function formatWhatsAppSummary(params: {
  tripTitle: string;
  tripEmoji?: string;
  summaries: CurrencySummary[];
  peopleById: Record<string, SharePerson>;
}): string {
  const { tripTitle, tripEmoji = '🧳', summaries, peopleById } = params;
  if (summaries.length === 0) {
    return `${tripEmoji} *${tripTitle}*\nNo expenses logged yet.`;
  }

  const sections = summaries.map((summary) => {
    const total = formatMinorAmount(summary.totalSpendMinor, summary.currencyCode);
    const header = `*${tripEmoji} ${tripTitle} (${summary.currencyCode})*\nTotal Spend: ${total}`;

    if (summary.transfers.length === 0) {
      return `${header}\nStatus: All settled ✓`;
    }

    const lines = summary.transfers.map((t) => {
      const from = resolveName(peopleById, t.fromPersonId);
      const to = resolveName(peopleById, t.toPersonId);
      const amt = formatMinorAmount(t.amountMinor, t.currencyCode);
      return `• ${from} → ${to}: ${amt}`;
    });

    return `${header}\n\n*Who Owes Whom:*\n${lines.join('\n')}`;
  });

  return sections.join('\n\n---\n\n');
}

export function formatEmailSummary(params: {
  tripTitle: string;
  summaries: CurrencySummary[];
  peopleById: Record<string, SharePerson>;
}): { subject: string; body: string } {
  const { tripTitle, summaries, peopleById } = params;
  const currencyCodes = summaries.map((s) => s.currencyCode).join(' / ');
  const subject = currencyCodes
    ? `[Travelmate] ${tripTitle} Summary (${currencyCodes})`
    : `[Travelmate] ${tripTitle} Summary`;

  if (summaries.length === 0) {
    return {
      subject,
      body: `Hi team,\n\nNo expenses have been logged for ${tripTitle} yet.\n\nSent from Travelmate`,
    };
  }

  const sections = summaries.map((summary) => {
    const total = formatMinorAmount(summary.totalSpendMinor, summary.currencyCode);
    const lines =
      summary.transfers.length === 0
        ? ['  - All settled']
        : summary.transfers.map((t) => {
            const from = resolveName(peopleById, t.fromPersonId);
            const to = resolveName(peopleById, t.toPersonId);
            const amt = formatMinorAmount(t.amountMinor, t.currencyCode);
            return `  - ${from} owes ${to}: ${amt}`;
          });

    return `Currency: ${summary.currencyCode}\nTotal Spend: ${total}\nTransfers:\n${lines.join('\n')}`;
  });

  const body = `Hi team,\n\nHere is our consolidated expense summary for ${tripTitle}:\n\n${sections.join(
    '\n\n'
  )}\n\nSent from Travelmate`;

  return { subject, body };
}

export function buildWhatsAppUrl(text: string, phone?: string | null): string {
  const encoded = encodeURIComponent(text);
  const digits = phone ? phone.replace(/[^\d]/g, '') : '';
  if (digits) {
    return `https://wa.me/${digits}?text=${encoded}`;
  }
  return `whatsapp://send?text=${encoded}`;
}

export function buildMailtoUrl(params: {
  recipients: string[];
  subject: string;
  body: string;
}): string {
  const to = params.recipients.filter(Boolean).join(',');
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(
    params.subject
  )}&body=${encodeURIComponent(params.body)}`;
}
