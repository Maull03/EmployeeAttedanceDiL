import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';

import { getEmployees } from '@/api/employees';
import type {
  EvaluationScenario,
  EvaluationVariant,
  EvaluationLighting,
  EvaluationDistance,
} from '@/api/types';
import { Card } from '@/components/Card';
import { AdminPalette, Radius, Space, Typography } from '@/constants/theme';
import { useTestModeStore, type TestModeConfig } from '@/store/testMode';

const SCENARIOS: EvaluationScenario[] = ['REAL', 'PRINT', 'SCREEN'];
const VARIANTS: Record<EvaluationScenario, EvaluationVariant[]> = {
  REAL: ['REPEAT_1', 'REPEAT_2'],
  PRINT: ['4R', 'A4'],
  SCREEN: ['PHOTO', 'VIDEO'],
};
const LIGHTINGS: EvaluationLighting[] = ['BRIGHT', 'DIM'];
const DISTANCES: EvaluationDistance[] = [50, 100];
const FORCE_KINDS: TestModeConfig['force_kind'][] = [null, 'blink', 'turn'];

const SCENARIO_LABEL: Record<EvaluationScenario, string> = {
  REAL: 'Nyata (REAL)',
  PRINT: 'Cetak (PRINT)',
  SCREEN: 'Layar (SCREEN)',
};
const VARIANT_LABEL: Record<EvaluationVariant, string> = {
  REPEAT_1: 'Percobaan 1',
  REPEAT_2: 'Percobaan 2',
  '4R': 'Foto 4R',
  A4: 'Foto A4',
  PHOTO: 'Foto Layar',
  VIDEO: 'Video Layar',
};
const LIGHTING_LABEL: Record<EvaluationLighting, string> = {
  BRIGHT: 'Terang',
  DIM: 'Redup',
};
const FORCE_KIND_LABEL: Record<string, string> = {
  '': 'Acak',
  blink: 'Kedip Mata',
  turn: 'Toleh Kepala',
};

export function TrialConfigForm() {
  const { config, setConfig } = useTestModeStore();

  const { data: employees } = useQuery({
    queryKey: ['employees', '', 'active'],
    queryFn: () => getEmployees({ active: true }),
  });

  const availableVariants = VARIANTS[config.scenario];

  function handleScenarioChange(s: EvaluationScenario) {
    const firstVariant = VARIANTS[s][0];
    setConfig({ scenario: s, variant: firstVariant });
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <Text style={styles.groupTitle}>Parameter Eksperimen</Text>
      <Card style={styles.groupCard}>
        <FieldLabel>Skenario</FieldLabel>
        <OptionRow>
          {SCENARIOS.map((s) => (
            <ChipButton
              key={s}
              label={SCENARIO_LABEL[s]}
              active={config.scenario === s}
              onPress={() => handleScenarioChange(s)}
            />
          ))}
        </OptionRow>

        <FieldLabel>Varian</FieldLabel>
        <OptionRow>
          {availableVariants.map((v) => (
            <ChipButton
              key={v}
              label={VARIANT_LABEL[v]}
              active={config.variant === v}
              onPress={() => setConfig({ variant: v })}
            />
          ))}
        </OptionRow>

        <FieldLabel>Pencahayaan</FieldLabel>
        <OptionRow>
          {LIGHTINGS.map((l) => (
            <ChipButton
              key={l}
              label={LIGHTING_LABEL[l]}
              active={config.lighting === l}
              onPress={() => setConfig({ lighting: l })}
            />
          ))}
        </OptionRow>

        <FieldLabel>Jarak Kamera</FieldLabel>
        <OptionRow>
          {DISTANCES.map((d) => (
            <ChipButton
              key={d}
              label={`${d} cm`}
              active={config.distance_cm === d}
              onPress={() => setConfig({ distance_cm: d })}
            />
          ))}
        </OptionRow>

        <FieldLabel>Jenis Tantangan Liveness</FieldLabel>
        <OptionRow>
          {FORCE_KINDS.map((k) => (
            <ChipButton
              key={k ?? 'auto'}
              label={FORCE_KIND_LABEL[k ?? '']}
              active={config.force_kind === k}
              onPress={() => setConfig({ force_kind: k })}
            />
          ))}
        </OptionRow>
      </Card>

      <Text style={styles.groupTitle}>Subjek & Catatan</Text>
      <Card style={styles.groupCard}>
        <FieldLabel>Subjek Karyawan</FieldLabel>
        <OptionRow>
          {(employees ?? []).map((emp) => (
            <ChipButton
              key={emp.id}
              label={emp.full_name}
              active={config.subject_employee_id === emp.id}
              onPress={() => setConfig({ subject_employee_id: emp.id })}
            />
          ))}
          {!employees?.length ? (
            <Text style={styles.noEmp}>Belum ada karyawan aktif terdaftar.</Text>
          ) : null}
        </OptionRow>

        <FieldLabel>Catatan Tambahan (Opsional)</FieldLabel>
        <TextInput
          style={styles.noteInput}
          value={config.note}
          onChangeText={(t) => setConfig({ note: t })}
          placeholder="Contoh: pencahayaan ruangan sisi jendela"
          placeholderTextColor={AdminPalette.textMuted}
          multiline
          numberOfLines={2}
        />
      </Card>
    </ScrollView>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <Text style={styles.fieldLabel}>{children}</Text>;
}

function OptionRow({ children }: { children: React.ReactNode }) {
  return <View style={styles.optionRow}>{children}</View>;
}

function ChipButton({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.chip, active && styles.chipActive]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: {
    padding: Space.lg,
    gap: Space.sm,
    paddingBottom: Space.xxl,
  },
  groupTitle: {
    ...Typography.sectionHeader,
    marginTop: Space.xs,
  },
  groupCard: {
    borderRadius: Radius.lg,
    gap: Space.xs,
    marginBottom: Space.sm,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: AdminPalette.textSecondary,
    marginTop: Space.sm,
    marginBottom: 4,
  },
  optionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Space.sm,
  },
  chip: {
    minHeight: 36,
    paddingHorizontal: Space.md,
    paddingVertical: Space.xs + 2,
    borderRadius: Radius.sm,
    backgroundColor: AdminPalette.surfaceMuted,
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: AdminPalette.primaryMuted,
  },
  chipText: {
    fontSize: 13,
    color: AdminPalette.textSecondary,
    fontWeight: '500',
  },
  chipTextActive: {
    color: AdminPalette.primary,
    fontWeight: '600',
  },
  noEmp: {
    fontSize: 13,
    color: AdminPalette.textMuted,
  },
  noteInput: {
    borderRadius: Radius.sm,
    padding: Space.md,
    fontSize: 15,
    color: AdminPalette.text,
    backgroundColor: AdminPalette.surfaceMuted,
    minHeight: 68,
    textAlignVertical: 'top',
  },
});
