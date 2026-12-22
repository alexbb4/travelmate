import React, { useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Ellipse, Line, Path, Polygon } from 'react-native-svg';

import type { MarkupDocument, MarkupStroke } from '@/domain/markup';

interface MarkupOverlayProps {
  doc: MarkupDocument;
  width: number;
  height: number;
  draftStroke?: MarkupStroke | null;
  selectedPinId?: string | null;
  onSelectPin?: (pinId: string) => void;
  onEditPin?: (pinId: string) => void;
  onDeletePin?: (pinId: string) => void;
  selectedTextId?: string | null;
  onSelectText?: (textId: string) => void;
  onEditText?: (textId: string) => void;
  onDeleteText?: (textId: string) => void;
}

function renderStroke(stroke: MarkupStroke, width: number, height: number) {
  if (stroke.points.length === 0 || width <= 0 || height <= 0) return null;

  const pts = stroke.points.map((p) => ({ x: p.x * width, y: p.y * height }));
  const opacity = stroke.kind === 'highlighter' ? 0.42 : 1;
  const strokeWidth = stroke.kind === 'highlighter' ? stroke.width * 2.8 : stroke.width;

  if (stroke.kind === 'circle' && pts.length >= 2) {
    const start = pts[0];
    const end = pts[pts.length - 1];
    const cx = (start.x + end.x) / 2;
    const cy = (start.y + end.y) / 2;
    const rx = Math.max(8, Math.abs(end.x - start.x) / 2);
    const ry = Math.max(8, Math.abs(end.y - start.y) / 2);
    return (
      <Ellipse
        key={stroke.id}
        cx={cx}
        cy={cy}
        rx={rx}
        ry={ry}
        fill="none"
        stroke={stroke.color}
        strokeWidth={strokeWidth}
        opacity={opacity}
      />
    );
  }

  if (stroke.kind === 'arrow' && pts.length >= 2) {
    const start = pts[0];
    const end = pts[pts.length - 1];
    const angle = Math.atan2(end.y - start.y, end.x - start.x);
    const headLen = 14;
    const p1x = end.x - headLen * Math.cos(angle - Math.PI / 6);
    const p1y = end.y - headLen * Math.sin(angle - Math.PI / 6);
    const p2x = end.x - headLen * Math.cos(angle + Math.PI / 6);
    const p2y = end.y - headLen * Math.sin(angle + Math.PI / 6);
    return (
      <React.Fragment key={stroke.id}>
        <Line
          x1={start.x}
          y1={start.y}
          x2={end.x}
          y2={end.y}
          stroke={stroke.color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        <Polygon
          points={`${end.x},${end.y} ${p1x},${p1y} ${p2x},${p2y}`}
          fill={stroke.color}
        />
      </React.Fragment>
    );
  }

  const d = pts
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');

  return (
    <Path
      key={stroke.id}
      d={d}
      fill="none"
      stroke={stroke.color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={opacity}
    />
  );
}

export function MarkupOverlay({
  doc,
  width,
  height,
  draftStroke,
  selectedPinId,
  onSelectPin,
  onEditPin,
  onDeletePin,
  selectedTextId,
  onSelectText,
  onEditText,
  onDeleteText,
}: MarkupOverlayProps) {
  const lastTapRef = useRef<{ id: string; at: number } | null>(null);
  if (width <= 0 || height <= 0) return null;

  const isDoubleTap = (id: string) => {
    const now = Date.now();
    const prev = lastTapRef.current;
    if (prev && prev.id === id && now - prev.at < 350) {
      lastTapRef.current = null;
      return true;
    }
    lastTapRef.current = { id, at: now };
    return false;
  };

  const strokes = draftStroke ? [...doc.strokes, draftStroke] : doc.strokes;
  const texts = doc.texts ?? [];

  return (
    <View
      pointerEvents={onSelectPin ? 'box-none' : 'none'}
      style={[StyleSheet.absoluteFill, { width, height }]}
    >
      <Svg pointerEvents="none" width={width} height={height}>
        {strokes.map((stroke) => renderStroke(stroke, width, height))}
      </Svg>
      {doc.pins.map((pin) => {
        const compact = width < 170;
        const pinMaxWidth = Math.max(72, Math.min(160, width - 14));
        const safeLeft = Math.max(
          6,
          Math.min(Math.max(6, width - pinMaxWidth - 6), pin.x * width)
        );
        const safeTop = Math.max(6, Math.min(Math.max(6, height - 28), pin.y * height));
        const isSelected = selectedPinId === pin.id;
        const badgeStyle = [
          styles.pinBadge,
          {
            left: safeLeft,
            top: safeTop,
            maxWidth: pinMaxWidth,
            paddingHorizontal: compact ? 7 : 10,
            paddingVertical: compact ? 3 : 5,
            backgroundColor: pin.color,
            borderWidth: isSelected ? 2 : 0,
            borderColor: '#FFFFFF',
          },
        ];

        if (onSelectPin) {
          return (
            <Pressable
              key={pin.id}
              onPress={() => {
                if (isDoubleTap(`pin_${pin.id}`) && onEditPin) {
                  onEditPin(pin.id);
                  return;
                }
                onSelectPin(pin.id);
              }}
              style={badgeStyle}
            >
              <Text style={[styles.pinText, compact && { fontSize: 10 }]} numberOfLines={1}>
                📌 {pin.text}
              </Text>
              {isSelected && onDeletePin ? (
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    onDeletePin(pin.id);
                  }}
                  hitSlop={8}
                  style={styles.inlineDeleteBtn}
                >
                  <Text style={styles.inlineDeleteText}>×</Text>
                </Pressable>
              ) : null}
            </Pressable>
          );
        }

        return (
          <View key={pin.id} style={badgeStyle}>
            <Text style={[styles.pinText, compact && { fontSize: 10 }]} numberOfLines={1}>
              📌 {pin.text}
            </Text>
          </View>
        );
      })}
      {texts.map((t) => {
        const fontSize =
          width < 170
            ? t.size === 'lg'
              ? 14
              : t.size === 'sm'
              ? 10
              : 12
            : t.size === 'lg'
            ? 24
            : t.size === 'sm'
            ? 14
            : 18;
        const safeLeft = Math.max(8, Math.min(Math.max(8, width - 40), t.x * width));
        const safeTop = Math.max(8, Math.min(Math.max(8, height - 30), t.y * height));
        const isSel = selectedTextId === t.id;
        const label = (
          <Text
            style={[
              styles.letterText,
              {
                color: t.color,
                fontSize,
              },
            ]}
          >
            {t.text}
          </Text>
        );
        if (onSelectText) {
          return (
            <Pressable
              key={t.id}
              onPress={() => {
                if (isDoubleTap(`text_${t.id}`) && onEditText) {
                  onEditText(t.id);
                  return;
                }
                onSelectText(t.id);
              }}
              style={[
                styles.letterBox,
                { left: safeLeft, top: safeTop },
                isSel && styles.letterSelected,
              ]}
            >
              {label}
              {isSel && onDeleteText ? (
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    onDeleteText(t.id);
                  }}
                  hitSlop={8}
                  style={styles.inlineDeleteBtn}
                >
                  <Text style={styles.inlineDeleteText}>×</Text>
                </Pressable>
              ) : null}
            </Pressable>
          );
        }
        return (
          <View key={t.id} style={[styles.letterBox, { left: safeLeft, top: safeTop }]}>
            {label}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  pinBadge: {
    position: 'absolute',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    maxWidth: 160,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  pinText: {
    color: '#141413',
    fontSize: 11,
    fontWeight: '700',
  },
  letterBox: {
    position: 'absolute',
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 6,
  },
  letterSelected: {
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  letterText: {
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  inlineDeleteBtn: {
    position: 'absolute',
    top: -10,
    right: -10,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 4,
  },
  inlineDeleteText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
    lineHeight: 15,
  },
});
