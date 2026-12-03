import { formatMinorAmount, fromMinorUnits, toMinorUnits } from '../currency';

describe('currency', () => {
  it('converts decimal strings to integer minor units safely', () => {
    expect(toMinorUnits('1200', 'INR')).toBe(120000);
    expect(toMinorUnits('1200.50', 'INR')).toBe(120050);
    expect(toMinorUnits('19.99', 'USD')).toBe(1999);
    expect(toMinorUnits('1500', 'JPY')).toBe(1500);
    expect(toMinorUnits('1,450.25', 'THB')).toBe(145025);
  });

  it('handles zero-decimal currencies cleanly', () => {
    expect(fromMinorUnits(1500, 'JPY')).toBe(1500);
    expect(formatMinorAmount(1500, 'JPY')).toBe('¥1,500');
  });

  it('formats INR and USD with clean whole/decimal display', () => {
    expect(formatMinorAmount(120000, 'INR')).toBe('₹1,200');
    expect(formatMinorAmount(1485000, 'INR')).toBe('₹14,850');
    expect(formatMinorAmount(125050, 'INR')).toBe('₹1,250.50');
    expect(formatMinorAmount(340000, 'INR', { signed: true })).toBe('+₹3,400');
    expect(formatMinorAmount(-180000, 'INR')).toBe('-₹1,800');
    expect(formatMinorAmount(4250, 'USD', { showCode: true })).toBe('$42.50 USD');
  });
});
