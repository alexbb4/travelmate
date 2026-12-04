import { fromMinorUnits } from './currency';

const UPI_REGEX = /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]{2,}$/;

/** Checks whether a UPI VPA handle looks syntactically valid (e.g. name@okicici). */
export function isValidUpiId(upiId?: string | null): boolean {
  if (!upiId) return false;
  return UPI_REGEX.test(upiId.trim());
}

/** Builds an Android UPI payment intent URI for INR transfers, or null if unsupported/invalid. */
export function buildUpiPayUrl(params: {
  upiId?: string | null;
  payeeName: string;
  amountMinor: number;
  currencyCode: string;
  note?: string;
}): string | null {
  if (params.currencyCode.toUpperCase() !== 'INR') return null;
  if (params.amountMinor <= 0) return null;
  if (!isValidUpiId(params.upiId)) return null;

  const pa = params.upiId!.trim();
  const pn = params.payeeName.trim() || 'Travelmate Friend';
  const am = fromMinorUnits(params.amountMinor, 'INR').toFixed(2);
  const tn = (params.note ?? 'Travelmate trip settlement').trim();

  return (
    `upi://pay?pa=${encodeURIComponent(pa)}` +
    `&pn=${encodeURIComponent(pn)}` +
    `&am=${encodeURIComponent(am)}` +
    `&cu=INR` +
    `&tn=${encodeURIComponent(tn)}`
  );
}
