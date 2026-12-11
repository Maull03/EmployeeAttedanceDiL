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
import { SegmentedControl } from '@/components/SegmentedControl';
import {
  AdminPalette,
  Hairline,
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

const VIEW_OPTIONS = [
  { key: 'monthly', label: 'Bulanan' },
  { key: 'history', label: 'Riwayat' },
] as const;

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
        title="Rekap"
        subtitle={
          viewMode === 'monthly'
            ? `Periode ${month}`
            : `${filteredHistory.length} catatan`
        }
        right={
          <TouchableOpacity
            style={[styles.exportBtn, isExporting && styles.btnDisabled]}
            onPress={handleExportCSV}
            disabled={isExporting}
            activeOpacity={0.7}
          >
            {isExporting ? (
              <ActivityIndicator size="small" color={AdminPalette.primary} />
            ) : (
              <>
                <Icon name="download" size={15} color={AdminPalette.primary} />
                <Text style={styles.exportBtnText}>CSV</Text>
              </>
            )}
          </TouchableOpacity>
        }
        bottom={
          <SegmentedControl
            options={VIEW_OPTIONS}
            value={viewMode}
            onChange={setViewMode}
          />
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
              <Icon name="search" size={16} color={AdminPalette.textSecondary} />
              <TextInput
                style={styles.searchInput}
                placeholder="Filter nama karyawan"
                placeholderTextColor={AdminPalette.textSecondary}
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
              title="Tidak Ada Riwayat"
              description="Belum ada transaksi absensi pada rentang tanggal ini."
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
              <Text style={styles.modalSubtitle}>Periode {month}</Text>
            </View>
            <TouchableOpacity
              onPress={() => setSelectedEmployee(null)}
              style={styles.closeBtn}
              activeOpacity={0.7}
            >
              <Icon name="x" size={16} color={AdminPalette.textSecondary} />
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
                  title="Tidak Ada Catatan"
                  description="Belum ada absensi pada periode ini."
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
          <Text style={styles.dailyName} numberOfLines={1}>
            {showName ? item.full_name : 'Catatan Kehadiran'}
          </Text>
          <Badge
            label={hasCheckout ? 'Lengkap' : 'Belum Pulang'}
            tone={hasCheckout ? 'success' : 'info'}
          />
        </View>

        <View style={styles.dailyTimes}>
          <TimeBlock
            label="Masuk"
            value={formatWIBClock(item.check_in_at)}
            color={SemanticPalette.successText}
          />
          <TimeBlock
            label="Pulang"
            value={formatWIBClock(item.check_out_at)}
            color={hasCheckout ? AdminPalette.text : AdminPalette.textMuted}
          />
          <TimeBlock
            label="Durasi"
            value={formatDuration(item.duration_minutes)}
            color={AdminPalette.primary}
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
    minHeight: 38,
    backgroundColor: AdminPalette.primaryMuted,
    borderRadius: Radius.pill,
    paddingHorizontal: Space.md + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  exportBtnText: {
    color: AdminPalette.primary,
    fontWeight: '600',
    fontSize: 13,
  },
  btnDisabled: {
    opacity: 0.5,
  },
  historyWrap: {
    flex: 1,
  },
  historyControls: {
    paddingHorizontal: Space.lg,
    paddingTop: Space.md,
    paddingBottom: Space.sm,
    gap: Space.sm,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    backgroundColor: AdminPalette.surfaceSubtle,
    borderRadius: Radius.sm,
    paddingHorizontal: Space.md,
    minHeight: 40,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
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
    backgroundColor: AdminPalette.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rangeChipActive: {
    backgroundColor: AdminPalette.primaryMuted,
  },
  rangeLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: AdminPalette.textSecondary,
  },
  rangeLabelActive: {
    color: AdminPalette.primary,
    fontWeight: '600',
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
    borderBottomWidth: Hairline,
    borderBottomColor: AdminPalette.separator,
  },
  modalTitleGroup: {
    flex: 1,
    gap: 2,
  },
  modalSubtitle: {
    fontSize: 13,
    color: AdminPalette.textSecondary,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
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
    borderRadius: Radius.lg,
    padding: Space.md + 2,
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
    color: AdminPalette.text,
  },
  dailyMonthText: {
    fontSize: 11,
    fontWeight: '500',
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
    fontSize: 15,
    fontWeight: '600',
    color: AdminPalette.text,
  },
  dailyTimes: {
    flexDirection: 'row',
    gap: Space.lg,
  },
  chip: {
    gap: 2,
  },
  chipLabel: {
    fontSize: 11,
    color: AdminPalette.textSecondary,
  },
  chipValue: {
    fontSize: 14,
    fontWeight: '600',
  },
});
