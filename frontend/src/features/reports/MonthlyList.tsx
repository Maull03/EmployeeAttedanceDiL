import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, FlatList } from 'react-native';
import type { MonthlyReportItem } from '@/api/types';
import { Palette, Radii, Shadows } from '@/constants/theme';

interface MonthlyListProps {
  data: MonthlyReportItem[];
  onSelectEmployee: (item: MonthlyReportItem) => void;
  listHeader?: React.ReactElement;
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return `${h}j ${m}m`;
}

export function MonthlyList({ data, onSelectEmployee, listHeader }: MonthlyListProps) {
  if (data.length === 0) {
    return (
      <View style={styles.emptyWrap}>
        {listHeader}
        <View style={styles.empty}>
          <View style={styles.emptyIconCircle}>
            <Ionicons name="document-text-outline" size={30} color={Palette.primary} />
          </View>
          <Text style={styles.emptyTitle}>Belum Ada Data Kehadiran</Text>
          <Text style={styles.emptyText}>
            Catatan absensi karyawan untuk bulan ini belum tersedia.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <FlatList
      data={data}
      keyExtractor={(item) => String(item.employee_id)}
      ListHeaderComponent={listHeader}
      contentContainerStyle={styles.list}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      renderItem={({ item }) => {
        const hasActivity = item.days_present > 0;
        const completeCheckout =
          item.days_present > 0 && item.days_with_checkout >= item.days_present;

        return (
          <TouchableOpacity
            style={styles.card}
            onPress={() => onSelectEmployee(item)}
            activeOpacity={0.78}
          >
            {/* Baris atas: Avatar + Nama + Status Pill + Chevron */}
            <View style={styles.topRow}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {item.full_name.charAt(0).toUpperCase()}
                </Text>
              </View>

              <View style={styles.identity}>
                <Text style={styles.name} numberOfLines={1}>
                  {item.full_name}
                </Text>
                <Text style={styles.empMeta}>ID Karyawan #{item.employee_id}</Text>
              </View>

              <View
                style={[
                  styles.statusPill,
                  completeCheckout
                    ? styles.pillComplete
                    : hasActivity
                      ? styles.pillPartial
                      : styles.pillMuted,
                ]}
              >
                <Text
                  style={[
                    styles.statusPillText,
                    completeCheckout
                      ? styles.pillCompleteText
                      : hasActivity
                        ? styles.pillPartialText
                        : styles.pillMutedText,
                  ]}
                >
                  {completeCheckout
                    ? 'Lengkap'
                    : hasActivity
                      ? 'Aktif'
                      : 'Nihil'}
                </Text>
              </View>

              <Ionicons name="chevron-forward" size={18} color={Palette.textSubtle} />
            </View>

            {/* Divider halus */}
            <View style={styles.cardDivider} />

            {/* Baris metrik sejajar */}
            <View style={styles.metricsRow}>
              <MetricCol
                icon="enter-outline"
                label="Hadir"
                value={`${item.days_present} hari`}
                color={Palette.success}
              />
              <MetricCol
                icon="exit-outline"
                label="Checkout"
                value={`${item.days_with_checkout} hari`}
                color={Palette.primary}
              />
              <MetricCol
                icon="time-outline"
                label="Durasi Kerja"
                value={formatDuration(item.total_work_minutes)}
                color={Palette.secondary}
              />
            </View>
          </TouchableOpacity>
        );
      }}
    />
  );
}

function MetricCol({
  icon,
  label,
  value,
  color,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  color: string;
}) {
  return (
    <View style={styles.metricCol}>
      <View style={styles.metricLabelRow}>
        <Ionicons name={icon} size={13} color={color} />
        <Text style={styles.metricLabel}>{label}</Text>
      </View>
      <Text style={[styles.metricValue, { color }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    padding: 16,
    paddingBottom: 112,
    width: '100%',
    maxWidth: 752,
    alignSelf: 'center',
  },
  separator: { height: 10 },
  emptyWrap: {
    flex: 1,
    padding: 16,
    width: '100%',
    maxWidth: 752,
    alignSelf: 'center',
  },
  empty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  emptyIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: Palette.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Palette.textPrimary,
    marginBottom: 6,
  },
  emptyText: {
    fontSize: 13,
    color: Palette.textMuted,
    textAlign: 'center',
    lineHeight: 19,
  },
  card: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    ...Shadows.card,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Palette.primarySoft,
    borderWidth: 1,
    borderColor: Palette.primaryBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: { fontSize: 17, fontWeight: '800', color: Palette.primary },
  identity: { flex: 1, gap: 2 },
  name: { fontSize: 15, fontWeight: '700', color: Palette.textPrimary },
  empMeta: { fontSize: 12, color: Palette.textMuted, fontWeight: '500' },
  statusPill: {
    borderRadius: Radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillComplete: { backgroundColor: Palette.successSoft },
  pillPartial: { backgroundColor: Palette.primarySoft },
  pillMuted: { backgroundColor: Palette.surfaceSubtle },
  statusPillText: { fontSize: 11, fontWeight: '700' },
  pillCompleteText: { color: Palette.success },
  pillPartialText: { color: Palette.primary },
  pillMutedText: { color: Palette.textMuted },
  cardDivider: {
    height: 1,
    backgroundColor: Palette.divider,
    marginVertical: 12,
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  metricCol: {
    flex: 1,
    backgroundColor: Palette.surfaceMuted,
    borderRadius: Radii.sm,
    paddingVertical: 8,
    paddingHorizontal: 10,
    gap: 3,
  },
  metricLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: Palette.textMuted,
  },
  metricValue: {
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
