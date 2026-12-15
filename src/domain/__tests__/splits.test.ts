import {
  computeEqualSplit,
  computePercentSplit,
  validateExactSplit,
} from '../splits';

describe('splits', () => {
  it('computes 2-of-3 partial equal splits accurately', () => {
    expect(computeEqualSplit(120000, ['alex', 'sam'])).toEqual({
      alex: 60000,
      sam: 60000,
    });
  });

  it('distributes indivisible remainders deterministically so total is exact', () => {
    const shares = computeEqualSplit(100, ['alex', 'sam', 'priya']);
    expect(shares).toEqual({
      alex: 34,
      sam: 33,
      priya: 33,
    });
    expect(Object.values(shares).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it('validates exact splits and rejects mismatched totals', () => {
    expect(validateExactSplit(1000, { alex: 700, sam: 300 })).toEqual({
      alex: 700,
      sam: 300,
    });
    expect(() => validateExactSplit(1000, { alex: 700, sam: 250 })).toThrow(
      /does not match/
    );
  });

  it('computes percentage splits using largest-remainder rounding', () => {
    const shares = computePercentSplit(
      100,
      { alex: 3333, sam: 3333, priya: 3334 },
      ['alex', 'sam', 'priya']
    );
    expect(Object.values(shares).reduce((a, b) => a + b, 0)).toBe(100);
    expect(shares.priya).toBe(34);
  });

  it('handles non-100% percentage totals by throwing a clear error', () => {
    expect(() =>
      computePercentSplit(10000, { alex: 5000, sam: 3000, priya: 1500 }, ['alex', 'sam', 'priya'])
    ).toThrow(/100%/);
  });
});
