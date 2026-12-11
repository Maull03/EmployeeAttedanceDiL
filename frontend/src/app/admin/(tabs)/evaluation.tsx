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
import type { EvaluationTrial, EvaluationScenario } from '@/api/types';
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
import { SummaryTable } from '@/features/evaluation/SummaryTable';
import { TrialConfigForm } from '@/features/evaluation/TrialConfigForm';
import { formatWIBShortDateTime } from '@/lib/time';
import { useTestModeStore } from '@/store/testMode';

type Tab = 'config' | 'trials' | 'summary';
type ScenarioFilter = 'ALL' | EvaluationScenario;

const SCENARIO_LABEL: Record<EvaluationScenario, string> = {
  REAL: 'Nyata',
  PRINT: 'Cetak',
  SCREEN: 'Layar',
};

export default function EvaluationScreen() {
  const [activeTab, setActiveTab] = useState<Tab>('config');
  const [scenarioFilter, setScenarioFilter] = useState<ScenarioFilter>('ALL');
  const [isExporting, setIsExporting] = useState(false);

  const { isActive, toggle } = useTestModeStore();
  const queryClient = useQueryClient();

  const {
    data: trials,
    isLoading: loadingTrials,
    isError: errorTrials,
    refetch: refetchTrials,
  } = useQuery({
    queryKey: ['evaluation-trials', scenarioFilter],
    queryFn: () =>
      getEvaluationTrials(scenarioFilter === 'ALL' ? undefined : scenarioFilter),
    enabled: activeTab === 'trials',
  });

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

  const { mutate: doDelete } = useMutation({
    mutationFn: (id: number) => deleteEvaluationTrial(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['evaluation-trials'] });
      queryClient.invalidateQueries({ queryKey: ['evaluation-summary'] });
    },
    onError: () => Alert.alert('Error', 'Gagal menghapus percobaan.'),
  });

  const handleDelete = (trial: EvaluationTrial) => {
    const label = trial.scenario ? SCENARIO_LABEL[trial.scenario] : 'Tanpa skenario';
    Alert.alert(
      'Hapus Percobaan',
      `Hapus data percobaan #${trial.id} (${label})?`,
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

      <ScreenHeader
        title="Evaluasi Biometrik"
        subtitle="Pengujian FAR, FRR, ARR, EER & Matriks 168 Trial"
        right={
          activeTab === 'summary' ? (
            <TouchableOpacity
              style={[styles.exportBtn, isExporting && styles.btnDisabled]}
              onPress={handleExport}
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
          ) : (
            <Badge
              label={isActive ? 'Dry-Run Aktif' : 'Nonaktif'}
              tone={isActive ? 'warning' : 'neutral'}
            />
          )
        }
        bottom={
          <View style={styles.segmentTrack}>
            {(
              [
                { key: 'config', label: 'Konfigurasi' },
                { key: 'trials', label: 'Percobaan' },
                { key: 'summary', label: 'Ringkasan' },
              ] as const
            ).map((tab) => {
              const selected = activeTab === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  style={[styles.segmentItem, selected && styles.segmentActive]}
                  onPress={() => setActiveTab(tab.key)}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.segmentLabel,
                      selected && styles.segmentLabelActive,
                    ]}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        }
      />

      {/* Dry-run switch strip */}
      <View style={[styles.switchRow, isActive && styles.switchRowActive]}>
        <View style={styles.switchInfo}>
          <Text style={styles.switchLabel}>Mode Pengujian (Dry-Run)</Text>
          <Text style={styles.switchSub}>
            Scan di kiosk mencatat trial evaluasi tanpa mengubah absensi harian.
          </Text>
        </View>
        <Switch
          value={isActive}
          onValueChange={toggle}
          trackColor={{ false: AdminPalette.borderStrong, true: AdminPalette.accent }}
          thumbColor="#FFFFFF"
        />
      </View>

      {activeTab === 'config' ? <TrialConfigForm /> : null}

      {activeTab === 'trials' ? (
        <View style={styles.trialsWrap}>
          <View style={styles.filterStrip}>
            {(
              [
                { key: 'ALL', label: 'Semua' },
                { key: 'REAL', label: 'REAL' },
                { key: 'PRINT', label: 'PRINT' },
                { key: 'SCREEN', label: 'SCREEN' },
              ] as const
            ).map((opt) => {
              const active = scenarioFilter === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[styles.filterChip, active && styles.filterChipActive]}
                  onPress={() => setScenarioFilter(opt.key)}
                  activeOpacity={0.75}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      active && styles.filterChipTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {loadingTrials ? (
            <Loading text="Memuat daftar percobaan…" />
          ) : errorTrials ? (
            <ErrorState
              message="Gagal memuat daftar percobaan evaluasi."
              onRetry={() => refetchTrials()}
            />
          ) : (trials ?? []).length === 0 ? (
            <EmptyState
              icon="activity"
              title="Belum ada percobaan tercatat"
              description="Aktifkan Mode Pengujian lalu lakukan scan di Kiosk untuk merekam trial."
            />
          ) : (
            <FlatList
              data={trials ?? []}
              keyExtractor={(item) => String(item.id)}
              contentContainerStyle={styles.list}
              ItemSeparatorComponent={() => <View style={{ height: Space.sm + 2 }} />}
              renderItem={({ item }) => (
                <TrialRow trial={item} onDelete={() => handleDelete(item)} />
              )}
            />
          )}
        </View>
      ) : null}

      {activeTab === 'summary' ? (
        loadingSummary ? (
          <Loading text="Menghitung metrik evaluasi…" />
        ) : errorSummary || !summary ? (
          <ErrorState
            message="Gagal memuat ringkasan evaluasi."
            onRetry={() => refetchSummary()}
          />
        ) : (
          <SummaryTable summary={summary} />
        )
      ) : null}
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
  const scenarioText = trial.scenario ? SCENARIO_LABEL[trial.scenario] : 'Lainnya';

  return (
    <View style={styles.trialCard}>
      <View style={styles.trialTop}>
        <View style={styles.trialMetaHead}>
          <Text style={[styles.trialId, Typography.tabular]}>#{trial.id}</Text>
          <Text style={styles.trialScenario}>{scenarioText}</Text>
          <Text style={[styles.trialTime, Typography.tabular]}>
            {formatWIBShortDateTime(trial.created_at)}
          </Text>
        </View>

        <View style={styles.trialActions}>
          <Badge
            label={accepted ? 'Diterima' : 'Ditolak'}
            tone={accepted ? 'success' : 'danger'}
          />
          <TouchableOpacity
            style={styles.deleteBtn}
            onPress={onDelete}
            accessibilityLabel={`Hapus percobaan ${trial.id}`}
          >
            <Icon name="trash" size={16} color={SemanticPalette.danger} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.trialDetails}>
        <Text style={[styles.trialMeta, Typography.tabular]}>
          {trial.variant ?? '-'} · {trial.lighting ?? '-'} ·{' '}
          {trial.distance_cm ? `${trial.distance_cm}cm` : '-'}
          {trial.processing_ms != null ? ` · ${trial.processing_ms}ms` : ''}
          {trial.match_distance != null ? ` · d=${trial.match_distance.toFixed(3)}` : ''}
        </Text>
        {trial.reason ? (
          <Text style={styles.trialReason}>Alasan: {trial.reason}</Text>
        ) : null}
        {trial.note ? (
          <Text style={styles.trialNote} numberOfLines={1}>
            Catatan: {trial.note}
          </Text>
        ) : null}
      </View>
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
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: AdminPalette.surface,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
    borderBottomWidth: 1,
    borderBottomColor: AdminPalette.border,
    gap: Space.md,
  },
  switchRowActive: {
    backgroundColor: SemanticPalette.warningTint,
  },
  switchInfo: {
    flex: 1,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: AdminPalette.text,
  },
  switchSub: {
    fontSize: 12,
    color: AdminPalette.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  trialsWrap: {
    flex: 1,
  },
  filterStrip: {
    flexDirection: 'row',
    gap: Space.sm,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
    backgroundColor: AdminPalette.surface,
    borderBottomWidth: 1,
    borderBottomColor: AdminPalette.border,
  },
  filterChip: {
    paddingHorizontal: Space.md,
    minHeight: 34,
    borderRadius: Radius.pill,
    backgroundColor: AdminPalette.surfaceMuted,
    justifyContent: 'center',
  },
  filterChipActive: {
    backgroundColor: AdminPalette.primary,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: AdminPalette.textSecondary,
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  list: {
    padding: Space.lg,
    paddingBottom: Space.xxl,
  },
  trialCard: {
    backgroundColor: AdminPalette.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: AdminPalette.border,
    padding: Space.md,
    gap: Space.sm,
  },
  trialTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  trialMetaHead: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    flexWrap: 'wrap',
  },
  trialId: {
    fontSize: 12,
    fontWeight: '700',
    color: AdminPalette.primary,
  },
  trialScenario: {
    fontSize: 14,
    fontWeight: '600',
    color: AdminPalette.text,
  },
  trialTime: {
    fontSize: 12,
    color: AdminPalette.textSecondary,
  },
  trialActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
  },
  deleteBtn: {
    width: 38,
    height: 38,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trialDetails: {
    gap: 2,
    borderTopWidth: 1,
    borderTopColor: AdminPalette.border,
    paddingTop: Space.xs + 2,
  },
  trialMeta: {
    fontSize: 12,
    color: AdminPalette.textSecondary,
  },
  trialReason: {
    fontSize: 12,
    fontWeight: '500',
    color: SemanticPalette.danger,
  },
  trialNote: {
    fontSize: 12,
    color: AdminPalette.textMuted,
  },
});
