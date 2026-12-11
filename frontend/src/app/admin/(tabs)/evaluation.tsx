import { Ionicons } from '@expo/vector-icons';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  Alert,
  Switch,
  StatusBar,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import {
  getEvaluationTrials,
  getEvaluationSummary,
  deleteEvaluationTrial,
  exportEvaluationCSV,
} from '@/api/evaluation';
import { Palette, Radii, Shadows } from '@/constants/theme';
import { useTestModeStore } from '@/store/testMode';
import { TrialConfigForm } from '@/features/evaluation/TrialConfigForm';
import { SummaryTable } from '@/features/evaluation/SummaryTable';
import { formatWIBShortDateTime } from '@/lib/time';
import type { EvaluationTrial, EvaluationScenario } from '@/api/types';

type Tab = 'config' | 'trials' | 'summary';
type IoniconName = keyof typeof Ionicons.glyphMap;

const SCENARIO_LABEL: Record<EvaluationScenario, string> = {
  REAL: 'Nyata',
  PRINT: 'Cetak',
  SCREEN: 'Layar',
};

const TAB_META: Record<Tab, { label: string; icon: IoniconName }> = {
  config: { label: 'Konfigurasi', icon: 'options-outline' },
  trials: { label: 'Percobaan', icon: 'list-outline' },
  summary: { label: 'Ringkasan', icon: 'stats-chart-outline' },
};

export default function EvaluationScreen() {
  const [activeTab, setActiveTab] = useState<Tab>('config');
  const [isExporting, setIsExporting] = useState(false);

  const { isActive, toggle } = useTestModeStore();
  const queryClient = useQueryClient();

  // ── Data percobaan ─────────────────────────────────────────
  const {
    data: trials,
    isLoading: loadingTrials,
    isError: errorTrials,
    refetch: refetchTrials,
  } = useQuery({
    queryKey: ['evaluation-trials'],
    queryFn: () => getEvaluationTrials(),
    enabled: activeTab === 'trials',
  });

  // ── Ringkasan FAR/FRR ──────────────────────────────────────
  const {
    data: summary,
    isLoading: loadingSummary,
    isError: errorSummary,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: ['evaluation-summary'],
    queryFn: getEvaluationSummary,
    enabled: activeTab === 'summary',
  });

  // ── Hapus percobaan ────────────────────────────────────────
  const { mutate: doDelete } = useMutation({
    mutationFn: (id: number) => deleteEvaluationTrial(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['evaluation-trials'] });
      queryClient.invalidateQueries({ queryKey: ['evaluation-summary'] });
    },
    onError: () => Alert.alert('Error', 'Gagal menghapus percobaan.'),
  });

  const handleDelete = (trial: EvaluationTrial) => {
    Alert.alert(
      'Hapus Percobaan',
      `Hapus percobaan #${trial.id} (${SCENARIO_LABEL[trial.scenario]})?`,
      [
        { text: 'Batal', style: 'cancel' },
        { text: 'Hapus', style: 'destructive', onPress: () => doDelete(trial.id) },
      ],
    );
  };

  const handleExport = async () => {
    setIsExporting(true);
    try {
      await exportEvaluationCSV();
    } catch {
      Alert.alert('Error', 'Gagal mengekspor data evaluasi.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />

      {/* ── Header ──────────────────────────────────────── */}
      <View style={styles.header}>
        <View style={styles.headerInner}>
          <View style={styles.headerLeft}>
            <Text style={styles.title}>Evaluasi FAR/FRR</Text>
            {/* Banner mode pengujian aktif */}
            {isActive && (
              <View style={styles.activeBadge}>
                <Ionicons name="flask" size={11} color={Palette.warning} />
                <Text style={styles.activeBadgeText}>MODE PENGUJIAN AKTIF</Text>
              </View>
            )}
          </View>
          {activeTab === 'summary' && (
            <TouchableOpacity
              style={[styles.exportBtn, isExporting && styles.btnDisabled]}
              onPress={handleExport}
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
          )}
        </View>
      </View>

      {/* ── Saklar Mode Pengujian ───────────────────────── */}
      <View style={styles.switchSection}>
        <View style={styles.switchRow}>
          <View style={styles.switchInfo}>
            <Text style={styles.switchLabel}>Aktifkan Mode Pengujian</Text>
            <Text style={styles.switchSub}>
              Scan akan menggunakan dry_run — tidak mencatat absensi nyata
            </Text>
          </View>
          <Switch
            value={isActive}
            onValueChange={toggle}
            trackColor={{ false: Palette.borderStrong, true: Palette.primaryBorder }}
            thumbColor={isActive ? Palette.primary : '#FFFFFF'}
          />
        </View>
      </View>

      {/* ── Tab bar ─────────────────────────────────────── */}
      <View style={styles.tabWrapper}>
        <View style={styles.tabBar}>
          {(['config', 'trials', 'summary'] as Tab[]).map((tab) => {
            const focused = activeTab === tab;
            const meta = TAB_META[tab];
            return (
              <TouchableOpacity
                key={tab}
                style={[styles.tab, focused && styles.tabActive]}
                onPress={() => setActiveTab(tab)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name={meta.icon}
                  size={14}
                  color={focused ? Palette.textInverse : Palette.textMuted}
                />
                <Text style={[styles.tabText, focused && styles.tabTextActive]}>
                  {meta.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* ── Konten tab ──────────────────────────────────── */}
      {activeTab === 'config' && (
        <View style={styles.configNote}>
          <View style={styles.configNoteBanner}>
            <View style={styles.configNoteCard}>
              <Ionicons name="information-circle-outline" size={18} color={Palette.warning} />
              <Text style={styles.configNoteText}>
                Mode pengujian {isActive ? 'aktif' : 'tidak aktif'}.{' '}
                {isActive
                  ? 'Layar scan akan mengirim metadata uji ke server.'
                  : 'Aktifkan saklar di atas untuk memulai pengujian.'}
              </Text>
            </View>
          </View>
          <TrialConfigForm />
        </View>
      )}

      {activeTab === 'trials' && (
        <>
          {loadingTrials ? (
            <View style={styles.center}>
              <ActivityIndicator size="large" color={Palette.primary} />
            </View>
          ) : errorTrials ? (
            <View style={styles.center}>
              <Text style={styles.errorText}>Gagal memuat data percobaan.</Text>
              <TouchableOpacity style={styles.retryBtn} onPress={() => refetchTrials()}>
                <Text style={styles.retryText}>Coba Lagi</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <FlatList
              data={trials ?? []}
              keyExtractor={(item) => String(item.id)}
              contentContainerStyle={styles.list}
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <View style={styles.emptyIconCircle}>
                    <Ionicons name="flask-outline" size={28} color={Palette.primary} />
                  </View>
                  <Text style={styles.empty}>Belum ada percobaan yang dicatat.</Text>
                </View>
              }
              ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
              renderItem={({ item }) => (
                <TrialRow trial={item} onDelete={() => handleDelete(item)} />
              )}
            />
          )}
        </>
      )}

      {activeTab === 'summary' && (
        <>
          {loadingSummary ? (
            <View style={styles.center}>
              <ActivityIndicator size="large" color={Palette.primary} />
            </View>
          ) : errorSummary || !summary ? (
            <View style={styles.center}>
              <Text style={styles.errorText}>Gagal memuat ringkasan.</Text>
              <TouchableOpacity style={styles.retryBtn} onPress={() => refetchSummary()}>
                <Text style={styles.retryText}>Coba Lagi</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <SummaryTable summary={summary} />
          )}
        </>
      )}
    </View>
  );
}

function TrialRow({
  trial,
  onDelete,
}: {
  trial: EvaluationTrial;
  onDelete: () => void;
}) {
  const accepted = trial.status === 'accepted';
  return (
    <View style={styles.trialCard}>
      <View style={styles.trialLeft}>
        <View style={styles.trialIdPill}>
          <Text style={styles.trialId}>#{trial.id}</Text>
        </View>
        <Text style={styles.trialTime}>{formatWIBShortDateTime(trial.created_at)}</Text>
      </View>
      <View style={styles.trialMid}>
        <Text style={styles.trialScenario}>{SCENARIO_LABEL[trial.scenario]}</Text>
        <Text style={styles.trialMeta}>
          {trial.variant} · {trial.lighting} · {trial.distance_cm}cm
        </Text>
        {trial.note ? (
          <Text style={styles.trialNote} numberOfLines={1}>
            {trial.note}
          </Text>
        ) : null}
      </View>
      <View style={styles.trialRight}>
        <View
          style={[
            styles.statusBadge,
            accepted ? styles.badgeAccepted : styles.badgeRejected,
          ]}
        >
          <Text
            style={[
              styles.statusText,
              accepted ? styles.statusTextAccepted : styles.statusTextRejected,
            ]}
          >
            {accepted ? 'Diterima' : 'Ditolak'}
          </Text>
        </View>
        <TouchableOpacity style={styles.deleteBtn} onPress={onDelete} accessibilityLabel="Hapus percobaan">
          <Ionicons name="trash-outline" size={17} color={Palette.textMuted} />
        </TouchableOpacity>
      </View>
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
  headerLeft: { gap: 5 },
  title: { fontSize: 22, fontWeight: '800', color: Palette.textPrimary, letterSpacing: -0.3 },
  activeBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Palette.warningSoft,
    borderWidth: 1,
    borderColor: Palette.warningBorder,
    borderRadius: Radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  activeBadgeText: { fontSize: 10, fontWeight: '800', color: Palette.warning },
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
  // ── Mode switch ──
  switchSection: {
    backgroundColor: Palette.surface,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
  },
  switchRow: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  switchInfo: { flex: 1 },
  switchLabel: { fontSize: 14, fontWeight: '700', color: Palette.textPrimary },
  switchSub: { fontSize: 12, color: Palette.textMuted, marginTop: 2 },
  // ── Tabs ──
  tabWrapper: {
    backgroundColor: Palette.surface,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
  },
  tabBar: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    flexDirection: 'row',
    backgroundColor: Palette.surfaceSubtle,
    borderRadius: Radii.pill,
    padding: 4,
    gap: 4,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: Radii.pill,
  },
  tabActive: {
    backgroundColor: Palette.primary,
    ...Shadows.card,
  },
  tabText: { fontSize: 12, color: Palette.textMuted, fontWeight: '700' },
  tabTextActive: { color: Palette.textInverse },
  // ── Config ──
  configNote: { flex: 1 },
  configNoteBanner: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  configNoteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Palette.warningSoft,
    borderWidth: 1,
    borderColor: Palette.warningBorder,
    padding: 12,
    borderRadius: Radii.md,
  },
  configNoteText: {
    flex: 1,
    fontSize: 13,
    color: Palette.warning,
    fontWeight: '600',
  },
  // ── List ──
  list: {
    padding: 16,
    paddingBottom: 112,
    width: '100%',
    maxWidth: 752,
    alignSelf: 'center',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 48,
    gap: 10,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Palette.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { textAlign: 'center', color: Palette.textMuted, fontSize: 14 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12, padding: 24, paddingBottom: 112 },
  errorText: { color: Palette.danger, fontSize: 15, textAlign: 'center' },
  retryBtn: {
    backgroundColor: Palette.primary,
    borderRadius: Radii.md,
    paddingVertical: 10,
    paddingHorizontal: 24,
  },
  retryText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  // ── Trial card ──
  trialCard: {
    flexDirection: 'row',
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: Palette.border,
    alignItems: 'center',
    ...Shadows.card,
  },
  trialLeft: { alignItems: 'center', width: 52, gap: 4 },
  trialIdPill: {
    backgroundColor: Palette.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  trialId: { fontSize: 11, fontWeight: '800', color: Palette.primary, fontVariant: ['tabular-nums'] },
  trialTime: { fontSize: 10, color: Palette.textSubtle, textAlign: 'center', fontVariant: ['tabular-nums'] },
  trialMid: { flex: 1, gap: 3 },
  trialScenario: { fontSize: 14, fontWeight: '700', color: Palette.textPrimary },
  trialMeta: { fontSize: 12, color: Palette.textMuted },
  trialNote: { fontSize: 11, color: Palette.textSubtle, fontStyle: 'italic' },
  trialRight: { alignItems: 'flex-end', gap: 8 },
  statusBadge: { borderRadius: Radii.pill, paddingHorizontal: 10, paddingVertical: 4 },
  badgeAccepted: { backgroundColor: Palette.successSoft },
  badgeRejected: { backgroundColor: Palette.dangerSoft },
  statusText: { fontSize: 11, fontWeight: '700' },
  statusTextAccepted: { color: Palette.success },
  statusTextRejected: { color: Palette.danger },
  deleteBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Palette.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
