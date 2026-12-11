import { View, Text, TouchableOpacity, StyleSheet, FlatList } from 'react-native';

import type { MonthlyReportItem } from '@/api/types';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import {
  AdminPalette,
  Hairline,
  Radius,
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
        title="Tidak Ada Catatan Kehadiran"
        description="Belum ada transaksi absensi pada bulan ini."
      />
    );
  }

  return (
    <FlatList
      data={data}
      keyExtractor={(item) => String(item.employee_id)}
      contentContainerStyle={styles.listContent}
      ItemSeparatorComponent={() => (
        <View style={styles.separatorTrack}>
          <View style={styles.separatorLine} />
        </View>
      )}
      renderItem={({ item, index }) => {
        const isFirst = index === 0;
        const isLast = index === data.length - 1;
        return (
          <View
            style={[
              styles.rowContainer,
              isFirst && styles.rowFirst,
              isLast && styles.rowLast,
            ]}
          >
            <TouchableOpacity
              style={styles.row}
              onPress={() => onSelectEmployee(item)}
              activeOpacity={0.7}
              accessibilityRole="button"
            >
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {item.full_name.charAt(0).toUpperCase()}
                </Text>
              </View>

              <View style={styles.info}>
                <Text style={styles.name} numberOfLines={1}>
                  {item.full_name}
                </Text>
                <Text style={[styles.subline, Typography.tabular]}>
                  {item.days_present} hari masuk · {item.days_with_checkout} pulang
                </Text>
              </View>

              <View style={styles.trailing}>
                <Text style={[styles.duration, Typography.tabular]}>
                  {formatDuration(item.total_work_minutes)}
                </Text>
                <Icon name="chevronRight" size={16} color={AdminPalette.textMuted} />
              </View>
            </TouchableOpacity>
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  listContent: {
    paddingHorizontal: Space.lg,
    paddingTop: Space.md,
    paddingBottom: Space.xxl,
  },
  rowContainer: {
    backgroundColor: AdminPalette.surface,
    overflow: 'hidden',
  },
  rowFirst: {
    borderTopLeftRadius: Radius.lg,
    borderTopRightRadius: Radius.lg,
  },
  rowLast: {
    borderBottomLeftRadius: Radius.lg,
    borderBottomRightRadius: Radius.lg,
  },
  separatorTrack: {
    backgroundColor: AdminPalette.surface,
  },
  separatorLine: {
    height: Hairline,
    backgroundColor: AdminPalette.separator,
    marginLeft: 68,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 62,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
    gap: Space.md,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: AdminPalette.primaryMuted,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '600',
    color: AdminPalette.primary,
  },
  info: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: 15,
    fontWeight: '600',
    color: AdminPalette.text,
  },
  subline: {
    fontSize: 13,
    color: AdminPalette.textSecondary,
  },
  trailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
  },
  duration: {
    fontSize: 14,
    fontWeight: '600',
    color: AdminPalette.primary,
  },
});
