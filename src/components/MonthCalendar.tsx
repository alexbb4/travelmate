import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { toLocalDateKey } from '@/domain/tripInsights';
import { useAppTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

interface MonthCalendarProps {
  mode: 'single' | 'range';
  selectedDate?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  minDate?: string | null;
  accentTone?: 'accent' | 'warm';
  onSelectDate?: (dateKey: string) => void;
  onChangeRange?: (nextStart: string, nextEnd: string) => void;
}

function parseDateKey(key?: string | null): Date | null {
  if (!key) return null;
  const m = key.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function MonthCalendar({
  mode,
  selectedDate,
  startDate,
  endDate,
  minDate,
  accentTone = 'accent',
  onSelectDate,
  onChangeRange,
}: MonthCalendarProps) {
  const { palette } = useAppTheme();
  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);

  const initialAnchor = useMemo(() => {
    const parsed = parseDateKey(selectedDate || startDate);
    return parsed ?? new Date();
  }, [selectedDate, startDate]);

  const [viewYear, setViewYear] = useState(initialAnchor.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialAnchor.getMonth());

  const monthLabel = useMemo(() => {
    const d = new Date(viewYear, viewMonth, 1);
    return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }, [viewYear, viewMonth]);

  const cells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstDay.getDay(); // 0..6
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const list: { key: string; day: number; inMonth: boolean }[] = [];
    for (let i = 0; i < startWeekday; i += 1) {
      const prevDate = new Date(viewYear, viewMonth, 1 - (startWeekday - i));
      list.push({
        key: toLocalDateKey(prevDate),
        day: prevDate.getDate(),
        inMonth: false,
      });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const cur = new Date(viewYear, viewMonth, d);
      list.push({
        key: toLocalDateKey(cur),
        day: d,
        inMonth: true,
      });
    }
    while (list.length % 7 !== 0) {
      const nextIdx = list.length - startWeekday - daysInMonth + 1;
      const nextDate = new Date(viewYear, viewMonth + 1, nextIdx);
      list.push({
        key: toLocalDateKey(nextDate),
        day: nextDate.getDate(),
        inMonth: false,
      });
    }
    return list;
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const handleTapDay = (dayKey: string) => {
    if (minDate && dayKey < minDate) return;

    if (mode === 'single') {
      onSelectDate?.(dayKey);
      return;
    }

    // Flexible 2-tap range selection:
    // 1st tap (or reset after both dates set) -> startDate
    // 2nd tap >= startDate -> endDate; if earlier -> restart startDate at tapped day
    const s = startDate?.trim() || '';
    const e = endDate?.trim() || '';
    if (!s || (s && e)) {
      onChangeRange?.(dayKey, '');
      return;
    }
    if (dayKey >= s) {
      onChangeRange?.(s, dayKey);
    } else {
      onChangeRange?.(dayKey, '');
    }
  };

  const activeBg = accentTone === 'warm' ? palette.warm : palette.accent;
  const activeInk = accentTone === 'warm' ? '#141413' : palette.accentInk;
  const rangeBg = accentTone === 'warm' ? palette.warmSoft : palette.accentSoft;

  return (
    <View style={[styles.wrap, { backgroundColor: palette.tile, borderColor: palette.border }]}>
      <View style={styles.header}>
        <Pressable onPress={() => shiftMonth(-1)} style={[styles.navBtn, { backgroundColor: palette.card }]}>
          <Text style={[styles.navText, { color: palette.ink }]}>‹</Text>
        </Pressable>
        <Text style={[styles.monthTitle, { color: palette.ink }]}>{monthLabel}</Text>
        <Pressable onPress={() => shiftMonth(1)} style={[styles.navBtn, { backgroundColor: palette.card }]}>
          <Text style={[styles.navText, { color: palette.ink }]}>›</Text>
        </Pressable>
      </View>

      <View style={styles.weekRow}>
        {WEEKDAYS.map((w, idx) => (
          <Text key={idx} style={[styles.weekText, { color: palette.muted }]}>
            {w}
          </Text>
        ))}
      </View>

      <View style={styles.grid}>
        {cells.map((cell) => {
          const disabled = Boolean(minDate && cell.key < minDate);
          const isToday = cell.key === todayKey;
          const isSelectedSingle = mode === 'single' && selectedDate === cell.key;
          const isStart = mode === 'range' && startDate === cell.key;
          const isEnd = mode === 'range' && endDate === cell.key;
          const isInRange =
            mode === 'range' &&
            Boolean(startDate && endDate && cell.key > startDate && cell.key < endDate);
          const isSelected = isSelectedSingle || isStart || isEnd;

          return (
            <Pressable
              key={cell.key}
              disabled={disabled}
              onPress={() => handleTapDay(cell.key)}
              style={[
                styles.dayCell,
                isInRange && { backgroundColor: rangeBg },
                isSelected && { backgroundColor: activeBg },
                !isSelected && isToday && { borderWidth: 1.5, borderColor: palette.accent },
              ]}
            >
              <Text
                style={[
                  styles.dayText,
                  { color: cell.inMonth ? palette.ink : palette.muted },
                  disabled && { color: palette.muted, opacity: 0.4 },
                  isInRange && { color: activeBg, fontWeight: '800' },
                  isSelected && { color: activeInk, fontWeight: '900' },
                ]}
              >
                {cell.day}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  navBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navText: { fontSize: 16, fontWeight: '900' },
  monthTitle: { fontSize: 13.5, fontWeight: '900' },
  weekRow: { flexDirection: 'row' },
  weekText: { flex: 1, textAlign: 'center', fontSize: 10.5, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: {
    width: '14.285%',
    height: 36,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayText: { fontSize: 12, fontWeight: '700' },
});
