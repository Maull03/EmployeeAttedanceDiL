import { View, Text, ScrollView, StyleSheet } from 'react-native';
import type { EvaluationSummary, EvaluationScenario } from '@/api/types';
import { Palette, Radii, Shadows } from '@/constants/theme';

interface SummaryTableProps {
  summary: EvaluationSummary;
}

const SCENARIO_LABELS: Record<EvaluationScenario, string> = {
  REAL: 'Nyata',
  PRINT: 'Cetak',
  SCREEN: 'Layar',
};

export function SummaryTable({ summary }: SummaryTableProps) {
  const scenarios = Object.entries(summary.scenarios) as [
    EvaluationScenario,
    (typeof summary.scenarios)[EvaluationScenario],
  ][];

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.innerWrap}>
        {/* Target */}
        <View style={styles.targetBadge}>
          <Text style={styles.targetText}>
            Target per skenario: {summary.target_per_scenario} percobaan
          </Text>
        </View>

        {/* Tabel per skenario */}
        {scenarios.map(([scenario, data]) => (
          <View key={scenario} style={styles.card}>
            <Text style={styles.cardTitle}>{SCENARIO_LABELS[scenario]}</Text>

            <View style={styles.row}>
              <MetricCell
                label="Total"
                value={`${data.total}/${summary.target_per_scenario}`}
                color={Palette.textPrimary}
              />
              <MetricCell label="Diterima" value={String(data.accepted)} color={Palette.successBright} />
              <MetricCell label="Ditolak" value={String(data.rejected)} color={Palette.danger} />
            </View>

            <View style={styles.divider} />

            <View style={styles.row}>
              <MetricCell
                label="FAR %"
                value={`${data.far_percent.toFixed(1)}%`}
                color={Palette.warningBright}
                hint="False Acceptance Rate"
              />
              <MetricCell
                label="FRR %"
                value={`${data.frr_percent.toFixed(1)}%`}
                color={Palette.secondary}
                hint="False Rejection Rate"
              />
              <MetricCell
                label="Tolak Serangan"
                value={`${data.attack_rejection_rate_percent.toFixed(1)}%`}
                color={Palette.info}
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.row}>
              <MetricCell
                label="Liveness Gagal"
                value={String(data.liveness_rejected)}
                color={Palette.danger}
              />
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function MetricCell({
  label,
  value,
  color,
  hint,
}: {
  label: string;
  value: string;
  color: string;
  hint?: string;
}) {
  return (
    <View style={styles.metric}>
      <Text style={[styles.metricValue, { color }]}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
      {hint && <Text style={styles.metricHint}>{hint}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: 16, paddingBottom: 112 },
  innerWrap: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    gap: 12,
  },
  targetBadge: {
    backgroundColor: Palette.primarySoft,
    borderWidth: 1,
    borderColor: Palette.primaryBorder,
    borderRadius: Radii.pill,
    padding: 11,
    alignItems: 'center',
  },
  targetText: { color: Palette.primary, fontWeight: '700', fontSize: 13 },
  card: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.xl,
    padding: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    ...Shadows.card,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: Palette.textPrimary,
    marginBottom: 14,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  divider: {
    height: 1,
    backgroundColor: Palette.divider,
    marginVertical: 12,
  },
  metric: { alignItems: 'center', flex: 1 },
  metricValue: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 2,
    fontVariant: ['tabular-nums'],
  },
  metricLabel: { fontSize: 11, color: Palette.textMuted, textAlign: 'center', fontWeight: '600' },
  metricHint: { fontSize: 10, color: Palette.textSubtle, textAlign: 'center', marginTop: 1 },
});
