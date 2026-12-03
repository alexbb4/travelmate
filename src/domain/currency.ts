export interface CurrencyInfo {
  code: string;
  symbol: string;
  name: string;
  decimals: number;
}

export const CURRENCIES: CurrencyInfo[] = [
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', decimals: 2 },
  { code: 'USD', symbol: '$', name: 'US Dollar', decimals: 2 },
  { code: 'EUR', symbol: '€', name: 'Euro', decimals: 2 },
  { code: 'GBP', symbol: '£', name: 'British Pound', decimals: 2 },
  { code: 'THB', symbol: '฿', name: 'Thai Baht', decimals: 2 },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', decimals: 0 },
  { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham', decimals: 2 },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', decimals: 2 },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', decimals: 2 },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', decimals: 2 },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc', decimals: 2 },
  { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit', decimals: 2 },
  { code: 'IDR', symbol: 'Rp', name: 'Indonesian Rupiah', decimals: 0 },
  { code: 'VND', symbol: '₫', name: 'Vietnamese Dong', decimals: 0 },
  { code: 'KRW', symbol: '₩', name: 'South Korean Won', decimals: 0 },
  { code: 'LKR', symbol: 'Rs', name: 'Sri Lankan Rupee', decimals: 2 },
  { code: 'NPR', symbol: 'रू', name: 'Nepalese Rupee', decimals: 2 },
  { code: 'TRY', symbol: '₺', name: 'Turkish Lira', decimals: 2 },
];

const CURRENCY_MAP = new Map<string, CurrencyInfo>(
  CURRENCIES.map((c) => [c.code.toUpperCase(), c])
);

export function getCurrencyInfo(code: string): CurrencyInfo {
  const upper = code.trim().toUpperCase();
  return (
    CURRENCY_MAP.get(upper) ?? {
      code: upper || 'USD',
      symbol: upper || '$',
      name: upper || 'Currency',
      decimals: 2,
    }
  );
}

/**
 * Converts a decimal string or number (e.g. "1200.50") to integer minor units
 * using string arithmetic to avoid IEEE-754 floating-point drift.
 */
export function toMinorUnits(input: string | number, currencyCode: string): number {
  const { decimals } = getCurrencyInfo(currencyCode);
  const raw = typeof input === 'number' ? String(input) : input;
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return 0;

  const negative = cleaned.startsWith('-');
  const unsigned = negative ? cleaned.slice(1) : cleaned;
  if (!/^\d+(\.\d*)?$/.test(unsigned)) {
    throw new Error(`Invalid amount "${input}" for currency ${currencyCode}`);
  }

  const [wholePart, fracPart = ''] = unsigned.split('.');
  const scale = 10 ** decimals;
  const wholeMinor = Number.parseInt(wholePart, 10) * scale;

  let fracMinor = 0;
  if (decimals > 0) {
    const padded = (fracPart + '0'.repeat(decimals + 1)).slice(0, decimals);
    fracMinor = Number.parseInt(padded, 10);
    // Round half-up on the next digit if user typed extra precision
    const nextDigit = Number.parseInt(fracPart[decimals] ?? '0', 10);
    if (nextDigit >= 5) {
      fracMinor += 1;
    }
  } else if (fracPart.length > 0 && Number.parseInt(fracPart[0] ?? '0', 10) >= 5) {
    fracMinor = 1;
  }

  const total = wholeMinor + fracMinor;
  return negative ? -total : total;
}

export function fromMinorUnits(minor: number, currencyCode: string): number {
  const { decimals } = getCurrencyInfo(currencyCode);
  return minor / 10 ** decimals;
}

export interface FormatOptions {
  signed?: boolean;
  showCode?: boolean;
  alwaysShowDecimals?: boolean;
}

export function formatMinorAmount(
  minor: number,
  currencyCode: string,
  options: FormatOptions = {}
): string {
  const info = getCurrencyInfo(currencyCode);
  const scale = 10 ** info.decimals;
  const absMinor = Math.abs(Math.round(minor));
  const whole = Math.floor(absMinor / scale);
  const frac = absMinor % scale;

  const locale = info.code === 'INR' ? 'en-IN' : 'en-US';
  const wholeFormatted = whole.toLocaleString(locale);

  let numberPart = wholeFormatted;
  if (info.decimals > 0 && (frac !== 0 || options.alwaysShowDecimals)) {
    numberPart += `.${String(frac).padStart(info.decimals, '0')}`;
  }

  const sign = minor < 0 ? '-' : options.signed && minor > 0 ? '+' : '';
  const base = `${sign}${info.symbol}${numberPart}`;
  return options.showCode ? `${base} ${info.code}` : base;
}
