import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Modal,
  FlatList,
  ActivityIndicator,
  Alert,
  StatusBar,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useState, useCallback, useMemo } from 'react';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getMonthlyReport, getAttendanceReport, downloadMonthlyCSV } from '@/api/reports';
import type { MonthlyReportItem, AttendanceReportItem } from '@/api/types';
import { Badge } from '@/components/Badge';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { Icon } from '@/components/Icon';
import { Loading } from '@/components/Loading';
import { ScreenHeader } from '@/components/ScreenHeader';
import {
  AdminPalette,
  Radius,
  SemanticPalette,
  Space,
  Typography,
} from '@/constants/theme';
import { MonthPicker } from '@/features/reports/MonthPicker';
import { MonthlyList } from '@/features/reports/MonthlyList';
import { currentMonthWIB, formatWIBClock } from '@/lib/time';

type ViewMode = 'monthly' | 'history';
type HistoryRange = 'today' | '7d' | 'month';

function getWIBDateOffset(daysDelta: number): string {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000 + daysDelta * 86_400_000);
  return now.toISOString().slice(0, 10);
}

function formatDuration(minutes: number | null): string {
  if (minutes == null) return '-';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}j ${m}m` : `${m}m`;
}

export default function ReportsScreen() {
  const insets = useSafeAreaInsets();
  const [viewMode, setViewMode] = useState<ViewMode>('monthly');
  const [month, setMonth] = useState(() => currentMonthWIB());
  const [historyRange, setHistoryRange] = useState<HistoryRange>('today');
  const [historySearch, setHistorySearch] = useState('');
  const [selectedEmployee, setSelectedEmployee] = useState<MonthlyReportItem | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const {
    data: monthly,
    isLoading: loadingMonthly,
    isError: errorMonthly,
    refetch: refetchMonthly,
  } = useQuery({
    queryKey: ['reports-monthly', month],
    queryFn: () => getMonthlyReport(month),
    enabled: viewMode === 'monthly',
  });

  const historyBounds = useMemo(() => {
    const todayStr = getWIBDateOffset(0);
    if (historyRange === 'today') {
      return { date_from: todayStr, date_to: todayStr };
    }
    if (historyRange === '7d') {
      return { date_from: getWIBDateOffset(-6), date_to: todayStr };
    }
    const [year, mon] = month.split('-');
    const lastDay = new Date(Number(year), Number(mon), 0).getDate();
    return {
      date_from: `${month}-01`,
      date_to: `${month}-${String(lastDay).padStart(2, '0')}`,
    };
  }, [historyRange, month]);

  const {
    data: historyRows,
    isLoading: loadingHistory,
    isError: errorHistory,
    refetch: refetchHistory,
  } = useQuery({
    queryKey: ['reports-history', historyBounds.date_from, historyBounds.date_to],
    queryFn: () => getAttendanceReport(historyBounds),
    enabled: viewMode === 'history',
  });

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const list = historyRows ?? [];
    if (!q) return list;
    return list.filter((item) => item.full_name.toLowerCase().includes(q));
  }, [historyRows, historySearch]);

  const { data: dailyDetail, isLoading: loadingDetail } = useQuery({
    queryKey: ['reports-daily', selectedEmployee?.employee_id, month],
    queryFn: () => {
      const [year, mon] = month.split('-');
      const lastDay = new Date(Number(year), Number(mon), 0).getDate();
      return getAttendanceReport({
        employee_id: selectedEmployee!.employee_id,
        date_from: `${month}-01`,
        date_to: `${month}-${String(lastDay).padStart(2, '0')}`,
      });
    },
    enabled: !!selectedEmployee,
  });

  const handleExportCSV = useCallback(async () => {
    setIsExporting(true);
    try {
      const csv = await downloadMonthlyCSV(month);
      const fileName = `rekap_${month}.csv`;
      const file = new File(Paths.document, fileName);
      await file.write(csv);
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'text/csv',
          dialogTitle: `Ekspor Rekap ${month}`,
        });
      } else {
        Alert.alert('Info', `File disimpan di: ${file.uri}`);
      }
    } catch {
      Alert.alert('Error', 'Gagal mengekspor CSV. Periksa koneksi server.');
    } finally {
      setIsExporting(false);
    }
  }, [month]);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />

      <ScreenHeader
        title="Laporan & Riwayat"
        subtitle={
          viewMode === 'monthly'
            ? `Rekap kehadiran periode ${month}`
            : `${filteredHistory.length} catatan transaksi`
        }
        right={
          <TouchableOpacity
            style={[styles.exportBtn, isExporting && styles.btnDisabled]}
            onPress={handleExportCSV}
            disabled={isExporting}
            activeOpacity={0.8}
          >
            {isExporting ? (
              <ActivityIndicator size="small" color={AdminPalette.primary} />
            ) : (
              <>
                <Icon name="download" size={14} color={AdminPalette.primary} />
                <Text style={styles.exportBtnText}>CSV</Text>
              </>
            )}
          </TouchableOpacity>
        }
        bottom={
          <View style={styles.segmentTrack}>
            <TouchableOpacity
              style={[
                styles.segmentItem,
                viewMode === 'monthly' && styles.segmentActive,
              ]}
              onPress={() => setViewMode('monthly')}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.segmentLabel,
                  viewMode === 'monthly' && styles.segmentLabelActive,
                ]}
              >
                Ringkasan Bulanan
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.segmentItem,
                viewMode === 'history' && styles.segmentActive,
              ]}
              onPress={() => setViewMode('history')}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.segmentLabel,
                  viewMode === 'history' && styles.segmentLabelActive,
                ]}
              >
                Riwayat Harian
              </Text>
            </TouchableOpacity>
          </View>
        }
      />

      {viewMode === 'monthly' ? (
        <>
          <MonthPicker value={month} onChange={setMonth} />

          {loadingMonthly ? (
            <Loading text="Memuat rekap bulanan…" />
          ) : errorMonthly ? (
            <ErrorState
              message="Gagal memuat data rekap bulanan."
              onRetry={() => refetchMonthly()}
            />
          ) : (
            <MonthlyList
              data={monthly ?? []}
              onSelectEmployee={setSelectedEmployee}
            />
          )}
        </>
      ) : (
        <View style={styles.historyWrap}>
          <View style={styles.historyControls}>
            <View style={styles.searchWrap}>
              <Icon name="search" size={16} color={AdminPalette.textMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder="Filter nama karyawan…"
                placeholderTextColor={AdminPalette.textMuted}
                value={historySearch}
                onChangeText={setHistorySearch}
              />
            </View>
            <View style={styles.rangeRow}>
              {(
                [
                  { key: 'today', label: 'Hari Ini' },
                  { key: '7d', label: '7 Hari' },
                  { key: 'month', label: `Bulan ${month}` },
                ] as const
              ).map((r) => {
                const active = historyRange === r.key;
                return (
                  <TouchableOpacity
                    key={r.key}
                    style={[styles.rangeChip, active && styles.rangeChipActive]}
                    onPress={() => setHistoryRange(r.key)}
                    activeOpacity={0.75}
                  >
                    <Text
                      style={[
                        styles.rangeLabel,
                        active && styles.rangeLabelActive,
                      ]}
                    >
                      {r.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {loadingHistory ? (
            <Loading text="Memuat riwayat absensi…" />
          ) : errorHistory ? (
            <ErrorState
              message="Gagal memuat riwayat absensi."
              onRetry={() => refetchHistory()}
            />
          ) : filteredHistory.length === 0 ? (
            <EmptyState
              icon="clock"
              title="Tidak ada riwayat absensi"
              description="Belum ada catatan absensi yang sesuai dengan rentang tanggal ini."
            />
          ) : (
            <FlatList
              data={filteredHistory}
              keyExtractor={(item) => `${item.employee_id}-${item.work_date}`}
              contentContainerStyle={styles.detailList}
              renderItem={({ item }) => <DailyRow item={item} showName />}
            />
          )}
        </View>
      )}

      {/* Employee daily breakdown modal */}
      <Modal
        visible={!!selectedEmployee}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSelectedEmployee(null)}
      >
        <View style={styles.modal}>
          <View
            style={[
              styles.modalHeader,
              { paddingTop: Math.max(insets.top, 16) + Space.xs },
            ]}
          >
            <View style={styles.modalTitleGroup}>
              <Text style={Typography.titleMedium} numberOfLines={1}>
                {selectedEmployee?.full_name}
              </Text>
              <Text style={styles.modalSubtitle}>Rincian periode {month}</Text>
            </View>
            <TouchableOpacity
              onPress={() => setSelectedEmployee(null)}
              style={styles.closeBtn}
              activeOpacity={0.75}
            >
              <Icon name="x" size={18} color={AdminPalette.textSecondary} />
            </TouchableOpacity>
          </View>

          {loadingDetail ? (
            <Loading text="Memuat rincian harian…" />
          ) : (
            <FlatList
              data={dailyDetail ?? []}
              keyExtractor={(item) => item.work_date}
              contentContainerStyle={styles.detailList}
              ListEmptyComponent={
                <EmptyState
                  icon="calendar"
                  title="Tidak ada catatan harian"
                  description="Karyawan ini belum memiliki catatan absensi pada periode dipilih."
                />
              }
              renderItem={({ item }) => <DailyRow item={item} />}
            />
          )}
        </View>
      </Modal>
    </View>
  );
}

function DailyRow({
  item,
  showName = false,
}: {
  item: AttendanceReportItem;
  showName?: boolean;
}) {
  const hasCheckout = !!item.check_out_at;
  return (
    <View style={styles.dailyRow}>
      <View style={styles.dailyDate}>
        <Text style={[styles.dailyDateText, Typography.tabular]}>
          {item.work_date.slice(8)}
        </Text>
        <Text style={[styles.dailyMonthText, Typography.tabular]}>
          {item.work_date.slice(0, 7)}
        </Text>
      </View>

      <View style={styles.dailyInfo}>
        <View style={styles.dailyTopLine}>
          {showName ? (
            <Text style={styles.dailyName} numberOfLines={1}>
              {item.full_name}
            </Text>
          ) : (
            <Text style={styles.dailyName}>Catatan Harian</Text>
          )}
          <Badge
            label={hasCheckout ? 'Lengkap' : 'Belum Pulang'}
            tone={hasCheckout ? 'success' : 'info'}
          />
        </View>

        <View style={styles.dailyTimes}>
          <TimeBlock
            label="Masuk"
            value={formatWIBClock(item.check_in_at)}
            color={SemanticPalette.success}
          />
          <TimeBlock
            label="Pulang"
            value={formatWIBClock(item.check_out_at)}
            color={hasCheckout ? AdminPalette.primary : AdminPalette.textMuted}
          />
          <TimeBlock
            label="Durasi"
            value={formatDuration(item.duration_minutes)}
            color={AdminPalette.accent}
          />
        </View>
      </View>
    </View>
  );
}

function TimeBlock({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color: string;
}) {
  return (
    <View style={styles.chip}>
      <Text style={styles.chipLabel}>{label}</Text>
      <Text style={[styles.chipValue, Typography.tabular, { color }]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: AdminPalette.background,
  },
  exportBtn: {
    minHeight: 40,
    borderWidth: 1,
    borderColor: AdminPalette.borderStrong,
    backgroundColor: AdminPalette.surface,
    borderRadius: Radius.sm,
    paddingHorizontal: Space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  exportBtnText: {
    color: AdminPalette.primary,
    fontWeight: '700',
    fontSize: 13,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  segmentTrack: {
    flexDirection: 'row',
    backgroundColor: AdminPalette.surfaceMuted,
    borderRadius: Radius.sm,
    padding: 3,
    gap: 3,
  },
  segmentItem: {
    flex: 1,
    minHeight: 38,
    borderRadius: Radius.sm - 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentActive: {
    backgroundColor: AdminPalette.surface,
    borderWidth: 1,
    borderColor: AdminPalette.border,
  },
  segmentLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: AdminPalette.textSecondary,
  },
  segmentLabelActive: {
    color: AdminPalette.primary,
  },
  historyWrap: {
    flex: 1,
  },
  historyControls: {
    backgroundColor: AdminPalette.surface,
    borderBottomWidth: 1,
    borderBottomColor: AdminPalette.border,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
    gap: Space.sm,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    backgroundColor: AdminPalette.background,
    borderWidth: 1,
    borderColor: AdminPalette.border,
    borderRadius: Radius.md,
    paddingHorizontal: Space.md,
    minHeight: 42,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: AdminPalette.text,
  },
  rangeRow: {
    flexDirection: 'row',
    gap: Space.xs + 2,
  },
  rangeChip: {
    paddingHorizontal: Space.md,
    minHeight: 34,
    borderRadius: Radius.pill,
    backgroundColor: AdminPalette.surfaceMuted,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rangeChipActive: {
    backgroundColor: AdminPalette.primary,
  },
  rangeLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: AdminPalette.textSecondary,
  },
  rangeLabelActive: {
    color: '#FFFFFF',
  },
  modal: {
    flex: 1,
    backgroundColor: AdminPalette.background,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.lg,
    paddingBottom: Space.md,
    backgroundColor: AdminPalette.surface,
    borderBottomWidth: 1,
    borderBottomColor: AdminPalette.border,
  },
  modalTitleGroup: {
    flex: 1,
    gap: 2,
  },
  modalSubtitle: {
    fontSize: 12,
    color: AdminPalette.textSecondary,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: Radius.pill,
    backgroundColor: AdminPalette.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailList: {
    padding: Space.lg,
    gap: Space.sm + 2,
    paddingBottom: Space.xxl,
  },
  dailyRow: {
    flexDirection: 'row',
    backgroundColor: AdminPalette.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: AdminPalette.border,
    padding: Space.md,
    gap: Space.md,
  },
  dailyDate: {
    width: 54,
    backgroundColor: AdminPalette.surfaceMuted,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Space.xs,
  },
  dailyDateText: {
    fontSize: 18,
    fontWeight: '700',
    color: AdminPalette.primary,
  },
  dailyMonthText: {
    fontSize: 10,
    fontWeight: '600',
    color: AdminPalette.textSecondary,
  },
  dailyInfo: {
    flex: 1,
    gap: Space.sm,
  },
  dailyTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  dailyName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: AdminPalette.text,
  },
  dailyTimes: {
    flexDirection: 'row',
    gap: Space.lg,
  },
  chip: {
    gap: 1,
  },
  chipLabel: {
    fontSize: 11,
    color: AdminPalette.textSecondary,
  },
  chipValue: {
    fontSize: 14,
    fontWeight: '700',
  },
});
