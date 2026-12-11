import { Ionicons } from '@expo/vector-icons';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';

import { Palette, Radii } from '@/constants/theme';
import { currentMonthWIB } from '@/lib/time';

interface MonthPickerProps {
  value: string; // YYYY-MM
  onChange: (month: string) => void;
}

function parseMonth(value: string): { year: number; month: number } {
  const [y, m] = value.split('-').map(Number);
  return { year: y, month: m };
}

function formatMonthLabel(value: string): string {
  const MONTHS = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  const { year, month } = parseMonth(value);
  return `${MONTHS[month - 1]} ${year}`;
}

function addMonth(value: string, delta: number): string {
  const { year, month } = parseMonth(value);
  const d = new Date(year, month - 1 + delta, 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function MonthPicker({ value, onChange }: MonthPickerProps) {
  const currentMonth = currentMonthWIB();
  const isCurrentMonth = value === currentMonth;

  return (
    <View style={styles.container}>
      <View style={styles.pillTrack}>
        <TouchableOpacity
          style={styles.arrow}
          onPress={() => onChange(addMonth(value, -1))}
          activeOpacity={0.75}
          accessibilityLabel="Bulan sebelumnya"
        >
          <Ionicons name="chevron-back" size={18} color={Palette.primary} />
        </TouchableOpacity>

        <View style={styles.labelWrap}>
          <Ionicons name="calendar-outline" size={16} color={Palette.primary} />
          <Text style={styles.label}>{formatMonthLabel(value)}</Text>
        </View>

        <TouchableOpacity
          style={[styles.arrow, isCurrentMonth && styles.arrowDisabled]}
          onPress={() => !isCurrentMonth && onChange(addMonth(value, 1))}
          disabled={isCurrentMonth}
          activeOpacity={0.75}
          accessibilityLabel="Bulan berikutnya"
        >
          <Ionicons
            name="chevron-forward"
            size={18}
            color={isCurrentMonth ? Palette.textSubtle : Palette.primary}
          />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: Palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
  },
  pillTrack: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Palette.surfaceMuted,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: 4,
  },
  arrow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowDisabled: {
    backgroundColor: Palette.surfaceSubtle,
    borderColor: 'transparent',
  },
  labelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  label: {
    fontSize: 15,
    fontWeight: '700',
    color: Palette.textPrimary,
    textAlign: 'center',
  },
});
