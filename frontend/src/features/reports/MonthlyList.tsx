import { View, Text, TouchableOpacity, StyleSheet, FlatList } from 'react-native';

import type { MonthlyReportItem } from '@/api/types';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import {
  AdminPalette,
  Radius,
  SemanticPalette,
  Space,
  Typography,
} from '@/constants/theme';

interface MonthlyListProps {
  data: MonthlyReportItem[];
  onSelectEmployee: (item: MonthlyReportItem) => void;
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return `${h}j ${m}m`;
}

export function MonthlyList({ data, onSelectEmployee }: MonthlyListProps) {
  if (data.length === 0) {
    return (
      <EmptyState
        icon="calendar"
        title="Tidak ada catatan kehadiran"
        description="Belum ada transaksi absensi yang tercatat pada bulan ini."
      />
    );
  }

  return (
    <FlatList
      data={data}
      keyExtractor={(item) => String(item.employee_id)}
      contentContainerStyle={styles.list}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      renderItem={({ item }) => (
        <TouchableOpacity
          style={styles.card}
          onPress={() => onSelectEmployee(item)}
          activeOpacity={0.75}
          accessibilityRole="button"
        >
          <View style={styles.row}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {item.full_name.charAt(0).toUpperCase()}
              </Text>
            </View>

            <View style={styles.info}>
              <Text style={styles.name} numberOfLines={1}>
                {item.full_name}
              </Text>
              <View style={styles.stats}>
                <StatPill
                  label="Hadir"
                  value={`${item.days_present} hr`}
                  color={SemanticPalette.success}
                />
                <StatPill
                  label="Pulang"
                  value={`${item.days_with_checkout} hr`}
                  color={AdminPalette.primary}
                />
                <StatPill
                  label="Durasi"
                  value={formatDuration(item.total_work_minutes)}
                  color={AdminPalette.accent}
                />
              </View>
            </View>

            <Icon name="chevronRight" size={18} color={AdminPalette.textMuted} />
          </View>
        </TouchableOpacity>
      )}
    />
  );
}

function StatPill({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color: string;
}) {
  return (
    <View style={styles.statPill}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, Typography.tabular, { color }]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    padding: Space.lg,
    paddingBottom: Space.xxl,
  },
  separator: {
    height: Space.sm + 2,
  },
  card: {
    backgroundColor: AdminPalette.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: AdminPalette.border,
    padding: Space.md + 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: AdminPalette.primaryMuted,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '700',
    color: AdminPalette.primary,
  },
  info: {
    flex: 1,
    gap: 6,
  },
  name: {
    fontSize: 15,
    fontWeight: '600',
    color: AdminPalette.text,
  },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Space.xs + 2,
  },
  statPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: AdminPalette.surfaceMuted,
    borderRadius: Radius.sm,
    paddingHorizontal: Space.sm,
    paddingVertical: 3,
  },
  statLabel: {
    fontSize: 11,
    color: AdminPalette.textSecondary,
  },
  statValue: {
    fontSize: 12,
    fontWeight: '700',
  },
});
