import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';

import { Icon } from '@/components/Icon';
import { AdminPalette, Radius, Space } from '@/constants/theme';
import { currentMonthWIB } from '@/lib/time';

interface MonthPickerProps {
  value: string;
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
      <TouchableOpacity
        style={styles.arrow}
        onPress={() => onChange(addMonth(value, -1))}
        activeOpacity={0.65}
        accessibilityRole="button"
        accessibilityLabel="Bulan sebelumnya"
      >
        <Icon name="chevronLeft" size={18} color={AdminPalette.primary} />
      </TouchableOpacity>

      <Text style={styles.label}>{formatMonthLabel(value)}</Text>

      <TouchableOpacity
        style={styles.arrow}
        onPress={() => !isCurrentMonth && onChange(addMonth(value, 1))}
        disabled={isCurrentMonth}
        activeOpacity={0.65}
        accessibilityRole="button"
        accessibilityLabel="Bulan berikutnya"
      >
        <Icon
          name="chevronRight"
          size={18}
          color={isCurrentMonth ? AdminPalette.textMuted : AdminPalette.primary}
        />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: AdminPalette.surface,
    borderRadius: Radius.lg,
    paddingHorizontal: Space.xs,
    paddingVertical: Space.xs,
    marginHorizontal: Space.lg,
    marginTop: Space.md,
  },
  arrow: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
    color: AdminPalette.text,
    textAlign: 'center',
    letterSpacing: -0.2,
  },
});
