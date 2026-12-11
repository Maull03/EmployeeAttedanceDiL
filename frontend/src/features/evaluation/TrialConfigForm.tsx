import { Ionicons } from '@expo/vector-icons';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';

import { Palette, Radii, Shadows } from '@/constants/theme';
import { useTestModeStore, type TestModeConfig } from '@/store/testMode';
import { getEmployees } from '@/api/employees';
import type {
  EvaluationScenario,
  EvaluationVariant,
  EvaluationLighting,
  EvaluationDistance,
} from '@/api/types';

type IoniconName = keyof typeof Ionicons.glyphMap;

const SCENARIOS: EvaluationScenario[] = ['REAL', 'PRINT', 'SCREEN'];
const VARIANTS: Record<EvaluationScenario, EvaluationVariant[]> = {
  REAL: ['REPEAT_1', 'REPEAT_2'],
  PRINT: ['4R', 'A4'],
  SCREEN: ['PHOTO', 'VIDEO'],
};
const LIGHTINGS: EvaluationLighting[] = ['BRIGHT', 'DIM'];
const DISTANCES: EvaluationDistance[] = [50, 100];
const FORCE_KINDS: (TestModeConfig['force_kind'])[] = [null, 'blink', 'turn'];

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
  PHOTO: 'Foto di Layar',
  VIDEO: 'Video di Layar',
};
const LIGHTING_LABEL: Record<EvaluationLighting, { label: string; icon: IoniconName }> = {
  BRIGHT: { label: 'Terang', icon: 'sunny-outline' },
  DIM: { label: 'Redup', icon: 'moon-outline' },
};
const FORCE_KIND_LABEL: Record<string, string> = {
  '': 'Acak (server)',
  blink: 'Kedip',
  turn: 'Toleh',
};

export function TrialConfigForm() {
  const { config, setConfig } = useTestModeStore();

  const { data: employees } = useQuery({
    queryKey: ['employees'],
    queryFn: () => getEmployees({ active: true }),
  });

  const availableVariants = VARIANTS[config.scenario];

  function handleScenarioChange(s: EvaluationScenario) {
    const firstVariant = VARIANTS[s][0];
    setConfig({ scenario: s, variant: firstVariant });
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        {/* Skenario */}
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

        {/* Varian */}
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

        {/* Pencahayaan */}
        <FieldLabel>Pencahayaan</FieldLabel>
        <OptionRow>
          {LIGHTINGS.map((l) => (
            <ChipButton
              key={l}
              icon={LIGHTING_LABEL[l].icon}
              label={LIGHTING_LABEL[l].label}
              active={config.lighting === l}
              onPress={() => setConfig({ lighting: l })}
            />
          ))}
        </OptionRow>

        {/* Jarak */}
        <FieldLabel>Jarak (cm)</FieldLabel>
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

        {/* Jenis challenge (force_kind) */}
        <FieldLabel>Jenis Challenge</FieldLabel>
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

        {/* Subjek karyawan */}
        <FieldLabel>Subjek Karyawan</FieldLabel>
        <View style={styles.empList}>
          {(employees ?? []).map((emp) => (
            <ChipButton
              key={emp.id}
              label={emp.full_name}
              active={config.subject_employee_id === emp.id}
              onPress={() => setConfig({ subject_employee_id: emp.id })}
            />
          ))}
          {!employees?.length && (
            <Text style={styles.noEmp}>Belum ada karyawan terdaftar.</Text>
          )}
        </View>

        {/* Catatan */}
        <FieldLabel>Catatan (opsional)</FieldLabel>
        <TextInput
          style={styles.noteInput}
          value={config.note}
          onChangeText={(t) => setConfig({ note: t })}
          placeholder="Mis: kondisi pencahayaan khusus…"
          placeholderTextColor={Palette.textSubtle}
          multiline
          numberOfLines={2}
        />
      </View>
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
  icon,
  label,
  active,
  onPress,
}: {
  icon?: IoniconName;
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.chip, active && styles.chipActive]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      {icon && (
        <Ionicons
          name={icon}
          size={14}
          color={active ? Palette.textInverse : Palette.textSecondary}
        />
      )}
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 112 },
  card: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    backgroundColor: Palette.surface,
    borderRadius: Radii.xl,
    padding: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    gap: 6,
    ...Shadows.card,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textSecondary,
    marginTop: 10,
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Palette.borderStrong,
    backgroundColor: Palette.surfaceMuted,
  },
  chipActive: {
    borderColor: Palette.primary,
    backgroundColor: Palette.primary,
  },
  chipText: { fontSize: 13, color: Palette.textSecondary, fontWeight: '600' },
  chipTextActive: { color: Palette.textInverse },
  empList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  noEmp: { fontSize: 13, color: Palette.textSubtle },
  noteInput: {
    borderWidth: 1,
    borderColor: Palette.borderStrong,
    borderRadius: Radii.md,
    padding: 12,
    fontSize: 14,
    color: Palette.textPrimary,
    backgroundColor: Palette.surfaceMuted,
    minHeight: 68,
    textAlignVertical: 'top',
  },
});
