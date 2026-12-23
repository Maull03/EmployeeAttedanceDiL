import { Ionicons } from '@expo/vector-icons';
import {
  View,
  Text,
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

import { getMonthlyReport, getAttendanceReport, downloadMonthlyCSV } from '@/api/reports';
import { Palette, Radii, Shadows } from '@/constants/theme';
import { MonthPicker } from '@/features/reports/MonthPicker';
import { MonthlyList } from '@/features/reports/MonthlyList';
import { currentMonthWIB, formatWIBClock } from '@/lib/time';
import type { MonthlyReportItem, AttendanceReportItem } from '@/api/types';

export default function ReportsScreen() {
  const [month, setMonth] = useState(() => currentMonthWIB());
  const [selectedEmployee, setSelectedEmployee] = useState<MonthlyReportItem | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  // ── Rekap bulanan ──────────────────────────────────────────
  const {
    data: monthly,
    isLoading: loadingMonthly,
    isError: errorMonthly,
    refetch: refetchMonthly,
  } = useQuery({
    queryKey: ['reports-monthly', month],
    queryFn: () => getMonthlyReport(month),
  });

  // ── Rincian harian (saat karyawan dipilih) ─────────────────
  const {
    data: dailyDetail,
    isLoading: loadingDetail,
  } = useQuery({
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

  // ── Ekspor CSV ─────────────────────────────────────────────
  const handleExportCSV = useCallback(async () => {
    setIsExporting(true);
    try {
      const csv = await downloadMonthlyCSV(month);
      const fileName = `rekap_${month}.csv`;
      // SDK 58: gunakan File + Paths (bukan FileSystem legacy)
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

  // ── KPI Summary Metrics ─────────────────────────────────────
  const kpi = useMemo(() => {
    const rows = monthly ?? [];
    const totalEmployees = rows.length;
    const totalPresent = rows.reduce((sum, r) => sum + r.days_present, 0);
    const totalCheckout = rows.reduce((sum, r) => sum + r.days_with_checkout, 0);
    const totalMinutes = rows.reduce((sum, r) => sum + r.total_work_minutes, 0);
    const totalHours = Math.floor(totalMinutes / 60);
    return { totalEmployees, totalPresent, totalCheckout, totalHours };
  }, [monthly]);

  const kpiGrid = (
    <View style={styles.kpiGrid}>
      <KpiCard
        icon="people-outline"
        iconColor={Palette.primary}
        iconBg={Palette.primarySoft}
        value={String(kpi.totalEmployees)}
        label="Karyawan"
      />
      <KpiCard
        icon="checkmark-done-outline"
        iconColor={Palette.success}
        iconBg={Palette.successSoft}
        value={String(kpi.totalPresent)}
        label="Total Hadir"
      />
      <KpiCard
        icon="exit-outline"
        iconColor={Palette.info}
        iconBg={Palette.infoSoft}
        value={String(kpi.totalCheckout)}
        label="Checkout"
      />
      <KpiCard
        icon="time-outline"
        iconColor={Palette.secondary}
        iconBg={Palette.secondarySoft}
        value={`${kpi.totalHours}j`}
        label="Jam Kerja"
      />
    </View>
  );

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />

      {/* ── Header ──────────────────────────────────────── */}
      <View style={styles.header}>
        <View style={styles.headerInner}>
          <View>
            <Text style={styles.title}>Rekap Kehadiran</Text>
            <Text style={styles.headerSub}>Ringkasan & log absensi bulanan</Text>
          </View>
          <TouchableOpacity
            style={[styles.exportBtn, isExporting && styles.btnDisabled]}
            onPress={handleExportCSV}
            disabled={isExporting}
            activeOpacity={0.8}
          >
            {isExporting ? (
              <ActivityIndicator size="small" color={Palette.primary} />
            ) : (
              <View style={styles.exportContent}>
                <Ionicons name="download-outline" size={15} color={Palette.primary} />
                <Text style={styles.exportBtnText}>CSV</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Pemilih bulan ───────────────────────────────── */}
      <MonthPicker value={month} onChange={setMonth} />

      {/* ── Konten ─────────────────────────────────────── */}
      {loadingMonthly ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Palette.primary} />
          <Text style={styles.loadingText}>Memuat rekap…</Text>
        </View>
      ) : errorMonthly ? (
        <View style={styles.center}>
          <View style={styles.errorIconWrap}>
            <Ionicons name="alert-circle-outline" size={28} color={Palette.danger} />
          </View>
          <Text style={styles.errorText}>Gagal memuat data rekap.</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={() => refetchMonthly()}>
            <Text style={styles.retryText}>Coba Lagi</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <MonthlyList
          data={monthly ?? []}
          onSelectEmployee={setSelectedEmployee}
          listHeader={kpiGrid}
        />
      )}

      {/* ── Modal rincian harian ────────────────────────── */}
      <Modal
        visible={!!selectedEmployee}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSelectedEmployee(null)}
      >
        <View style={styles.modal}>
          <View style={styles.modalHeader}>
            <View style={styles.modalTitleWrap}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {selectedEmployee?.full_name}
              </Text>
              <Text style={styles.modalSub}>Log kehadiran · {month}</Text>
            </View>
            <TouchableOpacity
              onPress={() => setSelectedEmployee(null)}
              style={styles.closeBtn}
              activeOpacity={0.7}
            >
              <Ionicons name="close" size={18} color={Palette.textSecondary} />
            </TouchableOpacity>
          </View>

          {loadingDetail ? (
            <View style={styles.center}>
              <ActivityIndicator size="large" color={Palette.primary} />
            </View>
          ) : (
            <FlatList
              data={dailyDetail ?? []}
              keyExtractor={(item) => item.work_date}
              contentContainerStyle={styles.detailList}
              ListEmptyComponent={
                <View style={styles.emptyModal}>
                  <Ionicons name="calendar-clear-outline" size={30} color={Palette.textSubtle} />
                  <Text style={styles.emptyDetail}>Tidak ada catatan absensi.</Text>
                </View>
              }
              renderItem={({ item }) => <DailyRow item={item} />}
            />
          )}
        </View>
      </Modal>
    </View>
  );
}

function KpiCard({
  icon,
  iconColor,
  iconBg,
  value,
  label,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  iconBg: string;
  value: string;
  label: string;
}) {
  return (
    <View style={styles.kpiCard}>
      <View style={[styles.kpiIconBox, { backgroundColor: iconBg }]}>
        <Ionicons name={icon} size={18} color={iconColor} />
      </View>
      <Text style={styles.kpiValue}>{value}</Text>
      <Text style={styles.kpiLabel}>{label}</Text>
    </View>
  );
}

function formatDuration(minutes: number | null): string {
  if (minutes == null) return '-';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}j ${m}m` : `${m}m`;
}

function DailyRow({ item }: { item: AttendanceReportItem }) {
  const hasCheckout = !!item.check_out_at;
  return (
    <View style={styles.dailyRow}>
      <View style={styles.dailyDate}>
        <Text style={styles.dailyDateText}>{item.work_date.slice(8)}</Text>
        <Text style={styles.dailyMonthText}>{item.work_date.slice(5, 7)}</Text>
      </View>

      <View style={styles.dailyInfo}>
        <View style={styles.dailyTopLine}>
          <View style={styles.durationWrap}>
            <Ionicons name="time-outline" size={13} color={Palette.textMuted} />
            <Text style={styles.dailyDuration}>{formatDuration(item.duration_minutes)}</Text>
          </View>
          <View
            style={[
              styles.dailyStatusPill,
              hasCheckout ? styles.dailyComplete : styles.dailyPending,
            ]}
          >
            <Text
              style={[
                styles.dailyStatusText,
                { color: hasCheckout ? Palette.success : Palette.warning },
              ]}
            >
              {hasCheckout ? 'Selesai' : 'Belum Pulang'}
            </Text>
          </View>
        </View>

        <View style={styles.dailyTimes}>
          <TimeChip
            icon="enter-outline"
            label="Masuk"
            value={formatWIBClock(item.check_in_at)}
            color={Palette.success}
            bg={Palette.successSoft}
          />
          <TimeChip
            icon="exit-outline"
            label="Pulang"
            value={formatWIBClock(item.check_out_at)}
            color={hasCheckout ? Palette.primary : Palette.textMuted}
            bg={hasCheckout ? Palette.primarySoft : Palette.surfaceMuted}
          />
        </View>
      </View>
    </View>
  );
}

function TimeChip({
  icon,
  label,
  value,
  color,
  bg,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  color: string;
  bg: string;
}) {
  return (
    <View style={[styles.chip, { backgroundColor: bg }]}>
      <Ionicons name={icon} size={13} color={color} />
      <Text style={[styles.chipLabel, { color }]}>{label}</Text>
      <Text style={styles.chipValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Palette.canvas },
  header: {
    backgroundColor: Palette.surface,
    paddingHorizontal: 16,
    paddingTop: 52,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
  },
  headerInner: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontSize: 22, fontWeight: '800', color: Palette.textPrimary, letterSpacing: -0.3 },
  headerSub: {
    fontSize: 12,
    fontWeight: '500',
    color: Palette.textMuted,
    marginTop: 2,
  },
  exportBtn: {
    backgroundColor: Palette.primarySoft,
    borderWidth: 1,
    borderColor: Palette.primaryBorder,
    borderRadius: Radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minWidth: 74,
    alignItems: 'center',
  },
  exportContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  exportBtnText: { color: Palette.primary, fontWeight: '700', fontSize: 13 },
  btnDisabled: { opacity: 0.6 },
  // ── KPI Summary Grid ──
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  kpiCard: {
    flex: 1,
    minWidth: '46%',
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: Palette.border,
    ...Shadows.card,
  },
  kpiIconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  kpiValue: {
    fontSize: 22,
    fontWeight: '800',
    color: Palette.textPrimary,
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.4,
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.textMuted,
    marginTop: 2,
  },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12, padding: 24 },
  errorIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Palette.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: { color: Palette.textMuted, fontSize: 14 },
  errorText: { color: Palette.danger, fontSize: 15, textAlign: 'center', fontWeight: '600' },
  retryBtn: {
    backgroundColor: Palette.primary,
    borderRadius: Radii.md,
    paddingVertical: 10,
    paddingHorizontal: 24,
  },
  retryText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  // ── Modal ──
  modal: { flex: 1, backgroundColor: Palette.canvas },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 14,
    backgroundColor: Palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
  },
  modalTitleWrap: { flex: 1 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: Palette.textPrimary },
  modalSub: { fontSize: 12, color: Palette.textMuted, marginTop: 2 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  detailList: {
    padding: 16,
    gap: 10,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  emptyModal: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 48,
    gap: 8,
  },
  emptyDetail: { textAlign: 'center', color: Palette.textMuted, fontSize: 14 },
  // ── Daily row ──
  dailyRow: {
    flexDirection: 'row',
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    padding: 14,
    gap: 14,
    borderWidth: 1,
    borderColor: Palette.border,
    alignItems: 'center',
    ...Shadows.card,
  },
  dailyDate: {
    width: 48,
    height: 54,
    borderRadius: Radii.md,
    backgroundColor: Palette.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dailyDateText: {
    fontSize: 19,
    fontWeight: '800',
    color: Palette.primary,
    fontVariant: ['tabular-nums'],
  },
  dailyMonthText: { fontSize: 11, color: Palette.textMuted, fontWeight: '700' },
  dailyInfo: { flex: 1, gap: 8 },
  dailyTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  durationWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dailyDuration: {
    fontSize: 12,
    color: Palette.textMuted,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  dailyStatusPill: {
    borderRadius: Radii.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  dailyComplete: { backgroundColor: Palette.successSoft },
  dailyPending: { backgroundColor: Palette.warningSoft },
  dailyStatusText: { fontSize: 11, fontWeight: '700' },
  dailyTimes: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: {
    flex: 1,
    minWidth: 112,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: Radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipLabel: { fontSize: 11, fontWeight: '700' },
  chipValue: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.textPrimary,
    fontVariant: ['tabular-nums'],
    marginLeft: 'auto',
  },
});
