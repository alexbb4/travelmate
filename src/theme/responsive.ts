import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';

export interface ResponsiveMetrics {
  width: number;
  height: number;
  isCompactPhone: boolean;
  isShortScreen: boolean;
  isTablet: boolean;
  isLargeTablet: boolean;
  horizontalPadding: number;
  masonryColumns: number;
  mosaicColumns: number;
  tripColumns: number;
  formMaxWidth: number;
  galleryMaxWidth: number;
  dockMaxWidth: number;
}

export function getResponsiveMetrics(width: number, height: number): ResponsiveMetrics {
  const isCompactPhone = width < 360;
  const isShortScreen = height < 660;
  const isTablet = width >= 600;
  const isLargeTablet = width >= 900;

  return {
    width,
    height,
    isCompactPhone,
    isShortScreen,
    isTablet,
    isLargeTablet,
    horizontalPadding: isCompactPhone ? 12 : isTablet ? 24 : 16,
    masonryColumns: isLargeTablet ? 4 : isTablet ? 3 : 2,
    mosaicColumns: isLargeTablet ? 5 : isTablet ? 4 : 3,
    tripColumns: width >= 720 ? 2 : 1,
    formMaxWidth: 620,
    galleryMaxWidth: 960,
    dockMaxWidth: 520,
  };
}

export function useResponsive(): ResponsiveMetrics {
  const { width, height } = useWindowDimensions();
  return useMemo(() => getResponsiveMetrics(width, height), [width, height]);
}
