jest.mock('react-native', () => ({
  useWindowDimensions: () => ({ width: 390, height: 844 }),
}));

import { getResponsiveMetrics } from '../../theme/responsive';

describe('responsive tablet metrics (iPad & Samsung Pad)', () => {
  it('detects compact phones cleanly', () => {
    const m = getResponsiveMetrics(320, 568);
    expect(m.isCompactPhone).toBe(true);
    expect(m.isShortScreen).toBe(true);
    expect(m.isTablet).toBe(false);
    expect(m.masonryColumns).toBe(2);
    expect(m.tripColumns).toBe(1);
  });

  it('scales cleanly for iPad Mini (768x1024) and Samsung Galaxy Tab (800x1280)', () => {
    for (const [w, h] of [
      [768, 1024],
      [800, 1280],
    ]) {
      const m = getResponsiveMetrics(w, h);
      expect(m.isTablet).toBe(true);
      expect(m.isLargeTablet).toBe(false);
      expect(m.masonryColumns).toBe(3);
      expect(m.mosaicColumns).toBe(4);
      expect(m.tripColumns).toBe(2);
      expect(m.horizontalPadding).toBe(24);
    }
  });

  it('scales cleanly for iPad Pro / Large Samsung Tab (1024x1366)', () => {
    const m = getResponsiveMetrics(1024, 1366);
    expect(m.isTablet).toBe(true);
    expect(m.isLargeTablet).toBe(true);
    expect(m.masonryColumns).toBe(4);
    expect(m.mosaicColumns).toBe(5);
    expect(m.tripColumns).toBe(2);
  });
});
