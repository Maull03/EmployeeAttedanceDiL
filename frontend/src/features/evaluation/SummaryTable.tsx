import { View, Text, ScrollView, StyleSheet } from 'react-native';

import type { EvaluationSummary, EvaluationScenario } from '@/api/types';
import { Badge } from '@/components/Badge';
import { Card } from '@/components/Card';
import {
  AdminPalette,
  SemanticPalette,
  Space,
  Typography,
} from '@/constants/theme';

interface SummaryTableProps {
  summary: EvaluationSummary;
}

const SCENARIO_LABELS: Record<EvaluationScenario, string> = {
  REAL: 'Skenario REAL (Wajah Asli)',
  PRINT: 'Skenario PRINT (Foto Cetak)',
  SCREEN: 'Skenario SCREEN (Layar Digital)',
};

export function SummaryTable({ summary }: SummaryTableProps) {
  const scenarios = Object.entries(summary.scenarios) as [
    EvaluationScenario,
    (typeof summary.scenarios)[EvaluationScenario],
  ][];

  const matrix = summary.breakdown.experiment_matrix;
  const overall = summary.breakdown.overall;
  const eer = summary.breakdown.eer;

  const actualTotal = matrix?.actual_valid_total ?? 0;
  const targetTotal = matrix?.target_total ?? summary.target_per_scenario * 3;
  const matrixPct = targetTotal > 0 ? Math.min(1, actualTotal / targetTotal) : 0;

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {/* Experiment Matrix Completeness */}
      <Card style={styles.sectionCard}>
        <View style={styles.rowBetween}>
          <Text style={Typography.sectionLabel}>Matriks 168 Percobaan</Text>
          <Badge
            label={matrix?.complete ? 'Lengkap' : `${actualTotal}/${targetTotal} Valid`}
            tone={matrix?.complete ? 'success' : 'info'}
          />
        </View>
        <View style={styles.progressTrack}>
          <View
            style={[styles.progressFill, { width: `${Math.round(matrixPct * 100)}%` }]}
          />
        </View>
        {overall ? (
          <View style={styles.overallGrid}>
            <MetricCell
              label="Akurasi Global"
              value={`${overall.overall_accuracy_percent.toFixed(1)}%`}
              color={AdminPalette.primary}
            />
            <MetricCell
              label="FAR"
              value={`${overall.far_percent.toFixed(1)}%`}
              color={SemanticPalette.warning}
            />
            <MetricCell
              label="FRR"
              value={`${overall.frr_percent.toFixed(1)}%`}
              color={SemanticPalette.info}
            />
            <MetricCell
              label="ARR"
              value={`${overall.attack_rejection_rate_percent.toFixed(1)}%`}
              color={SemanticPalette.success}
            />
          </View>
        ) : null}
      </Card>

      {/* Equal Error Rate (EER) */}
      {eer ? (
        <Card style={styles.sectionCard}>
          <View style={styles.rowBetween}>
            <Text style={Typography.sectionLabel}>Equal Error Rate (EER)</Text>
            <Badge
              label={eer.available ? 'Tersedia' : 'Belum Tersedia'}
              tone={eer.available ? 'success' : 'neutral'}
            />
          </View>
          {eer.available && eer.eer_percent != null ? (
            <View style={styles.overallGrid}>
              <MetricCell
                label="EER"
                value={`${eer.eer_percent.toFixed(2)}%`}
                color={AdminPalette.primary}
              />
              <MetricCell
                label="Ambang Batas"
                value={eer.threshold != null ? eer.threshold.toFixed(4) : '-'}
                color={AdminPalette.accent}
              />
              <MetricCell
                label="Sampel Genuine"
                value={String(eer.genuine_distance_count ?? 0)}
                color={SemanticPalette.success}
              />
              <MetricCell
                label="Sampel Impostor"
                value={String(eer.impostor_distance_count ?? 0)}
                color={SemanticPalette.danger}
              />
            </View>
          ) : (
            <Text style={styles.eerReason}>
              {eer.reason ??
                'Memerlukan sampel jarak matching dari percobaan REAL maupun spoof untuk menyapu threshold.'}
            </Text>
          )}
        </Card>
      ) : null}

      {/* Per-scenario Breakdown */}
      {scenarios.map(([scenario, data]) => {
        const scenarioPct =
          summary.target_per_scenario > 0
            ? Math.min(1, data.total / summary.target_per_scenario)
            : 0;
        const primaryMetric =
          scenario === 'REAL'
            ? { label: 'FRR', val: `${data.frr_percent.toFixed(1)}%`, color: SemanticPalette.info }
            : { label: 'FAR', val: `${data.far_percent.toFixed(1)}%`, color: SemanticPalette.warning };

        return (
          <Card key={scenario} style={styles.sectionCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>{SCENARIO_LABELS[scenario]}</Text>
              <Text style={[styles.countTag, Typography.tabular]}>
                {data.total}/{summary.target_per_scenario}
              </Text>
            </View>

            <View style={styles.progressTrackSmall}>
              <View
                style={[
                  styles.progressFillSmall,
                  { width: `${Math.round(scenarioPct * 100)}%` },
                ]}
              />
            </View>

            <View style={styles.gridRow}>
              <MetricCell
                label="Diterima"
                value={String(data.accepted)}
                color={SemanticPalette.success}
              />
              <MetricCell
                label="Ditolak"
                value={String(data.rejected)}
                color={SemanticPalette.danger}
              />
              <MetricCell
                label={primaryMetric.label}
                value={primaryMetric.val}
                color={primaryMetric.color}
              />
              <MetricCell
                label="ARR"
                value={`${data.attack_rejection_rate_percent.toFixed(1)}%`}
                color={AdminPalette.accent}
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.failureStrip}>
              <Text style={[styles.failureItem, Typography.tabular]}>
                Liveness gagal: {data.liveness_rejected}
              </Text>
              {data.identity_rejected != null ? (
                <Text style={[styles.failureItem, Typography.tabular]}>
                  Identitas: {data.identity_rejected}
                </Text>
              ) : null}
              {data.accuracy_percent != null ? (
                <Text style={[styles.failureItem, Typography.tabular]}>
                  Akurasi: {data.accuracy_percent.toFixed(1)}%
                </Text>
              ) : null}
            </View>
          </Card>
        );
      })}
    </ScrollView>
  );
}

function MetricCell({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color: string;
}) {
  return (
    <View style={styles.metric}>
      <Text style={[styles.metricValue, Typography.tabular, { color }]}>
        {value}
      </Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: {
    padding: Space.lg,
    gap: Space.md,
    paddingBottom: Space.xxl,
  },
  sectionCard: {
    gap: Space.md,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  progressTrack: {
    height: 6,
    backgroundColor: AdminPalette.surfaceMuted,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: AdminPalette.accent,
    borderRadius: 3,
  },
  progressTrackSmall: {
    height: 4,
    backgroundColor: AdminPalette.surfaceMuted,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFillSmall: {
    height: '100%',
    backgroundColor: AdminPalette.primary,
    borderRadius: 2,
  },
  overallGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Space.xs,
  },
  eerReason: {
    fontSize: 13,
    color: AdminPalette.textSecondary,
    lineHeight: 19,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: AdminPalette.text,
  },
  countTag: {
    fontSize: 13,
    fontWeight: '700',
    color: AdminPalette.primary,
  },
  gridRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  divider: {
    height: 1,
    backgroundColor: AdminPalette.border,
  },
  failureStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Space.md,
  },
  failureItem: {
    fontSize: 12,
    fontWeight: '500',
    color: AdminPalette.textSecondary,
  },
  metric: {
    alignItems: 'center',
    flex: 1,
  },
  metricValue: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 2,
  },
  metricLabel: {
    fontSize: 11,
    color: AdminPalette.textSecondary,
    textAlign: 'center',
  },
});
