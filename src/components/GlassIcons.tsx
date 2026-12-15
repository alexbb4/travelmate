import React from 'react';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

export function SearchIcon({ color, size = 15 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={11} cy={11} r={7} stroke={color} strokeWidth={2} />
      <Line
        x1={16.5}
        y1={16.5}
        x2={21}
        y2={21}
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function SlidersIcon({ color, size = 16 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Line x1={4} y1={7} x2={20} y2={7} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
      <Circle cx={9} cy={7} r={2.4} fill={color} />
      <Line x1={4} y1={12} x2={20} y2={12} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
      <Circle cx={15} cy={12} r={2.4} fill={color} />
      <Line x1={4} y1={17} x2={20} y2={17} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
      <Circle cx={10} cy={17} r={2.4} fill={color} />
    </Svg>
  );
}

export function CameraIcon({ color, size = 16 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 8.5C4 7.4 4.9 6.5 6 6.5H8.2L9.6 4.5H14.4L15.8 6.5H18C19.1 6.5 20 7.4 20 8.5V17.5C20 18.6 19.1 19.5 18 19.5H6C4.9 19.5 4 18.6 4 17.5V8.5Z"
        stroke={color}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <Circle cx={12} cy={13} r={3.2} stroke={color} strokeWidth={1.8} />
    </Svg>
  );
}

export function EditPencilIcon({ color, size = 13 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15.5 5.5L18.5 8.5L8.5 18.5H5.5V15.5L15.5 5.5Z"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function PinOutlineIcon({ color, size = 12 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 21C12 21 18 14.5 18 10C18 6.7 15.3 4 12 4C8.7 4 6 6.7 6 10C6 14.5 12 21 12 21Z"
        stroke={color}
        strokeWidth={2}
      />
      <Circle cx={12} cy={10} r={2} fill={color} />
    </Svg>
  );
}

export function BellOutlineIcon({ color, size = 13 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M18 15V10C18 6.7 15.3 4 12 4C8.7 4 6 6.7 6 10V15L4 17V18H20V17L18 15Z"
        stroke={color}
        strokeWidth={1.9}
        strokeLinejoin="round"
      />
      <Rect x={10.5} y={19} width={3} height={2} rx={1} fill={color} />
    </Svg>
  );
}
