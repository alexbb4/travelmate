import {
  buildMailtoUrl,
  buildWhatsAppUrl,
  formatEmailSummary,
  formatWhatsAppSummary,
} from '../shareFormatter';
import type { CurrencySummary } from '../settlement';

describe('shareFormatter', () => {
  const peopleById = {
    alex: { id: 'alex', name: 'Alex', phone: '+919800000001', email: 'alex@mail.com' },
    sam: { id: 'sam', name: 'Sam', phone: '+919800000410', email: 'sam@mail.com' },
  };

  const summaries: CurrencySummary[] = [
    {
      currencyCode: 'INR',
      totalSpendMinor: 1485000,
      expenseCount: 4,
      balancesByPerson: { alex: 180000, sam: -180000 },
      paidByPerson: { alex: 180000, sam: 0 },
      shareByPerson: { alex: 0, sam: 180000 },
      settledNetByPerson: { alex: 0, sam: 0 },
      ownerNetMinor: 180000,
      transfers: [
        { fromPersonId: 'sam', toPersonId: 'alex', amountMinor: 180000, currencyCode: 'INR' },
      ],
      isSettled: false,
    },
  ];

  it('formats WhatsApp and Email summaries cleanly', () => {
    const wa = formatWhatsAppSummary({
      tripTitle: 'Goa Weekend',
      tripEmoji: '🌴',
      summaries,
      peopleById,
    });
    expect(wa).toContain('*🌴 Goa Weekend (INR)*');
    expect(wa).toContain('Total Spend: ₹14,850');
    expect(wa).toContain('• Sam → Alex: ₹1,800');

    const email = formatEmailSummary({
      tripTitle: 'Goa Weekend',
      summaries,
      peopleById,
    });
    expect(email.subject).toBe('[Travelmate] Goa Weekend Summary (INR)');
    expect(email.body).toContain('Sam owes Alex: ₹1,800');
  });

  it('builds valid WhatsApp and mailto deep links', () => {
    expect(buildWhatsAppUrl('Hi', '+91 98000 00410')).toBe(
      'https://wa.me/919800000410?text=Hi'
    );
    expect(buildWhatsAppUrl('Hi')).toBe('whatsapp://send?text=Hi');
    expect(
      buildMailtoUrl({
        recipients: ['sam@mail.com'],
        subject: 'Trip',
        body: 'Hello',
      })
    ).toContain('mailto:sam%40mail.com?subject=Trip&body=Hello');
  });
});
