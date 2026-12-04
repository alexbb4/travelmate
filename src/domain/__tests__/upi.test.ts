import { buildUpiPayUrl, isValidUpiId } from '../upi';

describe('upi deep link builder', () => {
  test('validates UPI VPA handles properly', () => {
    expect(isValidUpiId('sam.travel@okicici')).toBe(true);
    expect(isValidUpiId('rohan-99@ybl')).toBe(true);
    expect(isValidUpiId('')).toBe(false);
    expect(isValidUpiId('invalidhandle')).toBe(false);
    expect(isValidUpiId('foo@x')).toBe(false);
  });

  test('builds properly encoded UPI intent URL for INR transfers', () => {
    const url = buildUpiPayUrl({
      upiId: 'sam@okicici',
      payeeName: 'Sam Verma',
      amountMinor: 75050,
      currencyCode: 'INR',
      note: 'Coorg Trip settle',
    });

    expect(url).toBe(
      'upi://pay?pa=sam%40okicici&pn=Sam%20Verma&am=750.50&cu=INR&tn=Coorg%20Trip%20settle'
    );
  });

  test('returns null for non-INR currency, missing UPI ID, or zero amount', () => {
    expect(
      buildUpiPayUrl({
        upiId: 'sam@okicici',
        payeeName: 'Sam',
        amountMinor: 5000,
        currencyCode: 'USD',
      })
    ).toBeNull();

    expect(
      buildUpiPayUrl({
        upiId: null,
        payeeName: 'Sam',
        amountMinor: 5000,
        currencyCode: 'INR',
      })
    ).toBeNull();

    expect(
      buildUpiPayUrl({
        upiId: 'sam@okicici',
        payeeName: 'Sam',
        amountMinor: 0,
        currencyCode: 'INR',
      })
    ).toBeNull();
  });
});
