import {
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { Employee } from '@/api/types';
import { Palette, Radii, Shadows } from '@/constants/theme';

const schema = z.object({
  employee_code: z.string().min(1, 'Kode karyawan wajib diisi'),
  full_name: z.string().min(1, 'Nama lengkap wajib diisi'),
  position: z.string().optional(),
});

export type EmployeeFormValues = z.infer<typeof schema>;

interface EmployeeFormProps {
  defaultValues?: Partial<Employee>;
  onSubmit: (data: EmployeeFormValues) => void;
  loading?: boolean;
  isEdit?: boolean;
}

export function EmployeeForm({
  defaultValues,
  onSubmit,
  loading = false,
  isEdit = false,
}: EmployeeFormProps) {
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<EmployeeFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      employee_code: defaultValues?.employee_code ?? '',
      full_name: defaultValues?.full_name ?? '',
      position: defaultValues?.position ?? '',
    },
  });

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      {/* Kode Karyawan */}
      <Text style={styles.label}>Kode Karyawan *</Text>
      <Controller
        control={control}
        name="employee_code"
        render={({ field: { onChange, onBlur, value } }) => (
          <TextInput
            style={[
              styles.input,
              isEdit && styles.inputDisabled,
              focusedField === 'employee_code' && styles.inputFocused,
              errors.employee_code && styles.inputError,
            ]}
            placeholder="Contoh: EMP001"
            placeholderTextColor={Palette.textSubtle}
            autoCapitalize="characters"
            value={value}
            onFocus={() => setFocusedField('employee_code')}
            onBlur={() => {
              setFocusedField(null);
              onBlur();
            }}
            onChangeText={onChange}
            editable={!loading && !isEdit}
          />
        )}
      />
      {errors.employee_code ? (
        <Text style={styles.fieldError}>{errors.employee_code.message}</Text>
      ) : null}

      {/* Nama Lengkap */}
      <Text style={[styles.label, styles.labelGap]}>Nama Lengkap *</Text>
      <Controller
        control={control}
        name="full_name"
        render={({ field: { onChange, onBlur, value } }) => (
          <TextInput
            style={[
              styles.input,
              focusedField === 'full_name' && styles.inputFocused,
              errors.full_name && styles.inputError,
            ]}
            placeholder="Nama lengkap karyawan"
            placeholderTextColor={Palette.textSubtle}
            value={value}
            onFocus={() => setFocusedField('full_name')}
            onBlur={() => {
              setFocusedField(null);
              onBlur();
            }}
            onChangeText={onChange}
            editable={!loading}
          />
        )}
      />
      {errors.full_name ? (
        <Text style={styles.fieldError}>{errors.full_name.message}</Text>
      ) : null}

      {/* Jabatan */}
      <Text style={[styles.label, styles.labelGap]}>Jabatan</Text>
      <Controller
        control={control}
        name="position"
        render={({ field: { onChange, onBlur, value } }) => (
          <TextInput
            style={[
              styles.input,
              focusedField === 'position' && styles.inputFocused,
            ]}
            placeholder="Jabatan (opsional)"
            placeholderTextColor={Palette.textSubtle}
            value={value ?? ''}
            onFocus={() => setFocusedField('position')}
            onBlur={() => {
              setFocusedField(null);
              onBlur();
            }}
            onChangeText={onChange}
            editable={!loading}
          />
        )}
      />

      {/* Submit */}
      <TouchableOpacity
        style={[styles.button, loading && styles.buttonDisabled]}
        onPress={() => handleSubmit(onSubmit)()}
        disabled={loading}
        activeOpacity={0.85}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>
            {isEdit ? 'Perbarui' : 'Simpan'}
          </Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 0 },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.textSecondary,
    marginBottom: 6,
  },
  labelGap: { marginTop: 16 },
  input: {
    borderWidth: 1,
    borderColor: Palette.borderStrong,
    borderRadius: Radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: Palette.textPrimary,
    backgroundColor: Palette.surfaceMuted,
  },
  inputDisabled: {
    backgroundColor: Palette.surfaceSubtle,
    color: Palette.textMuted,
  },
  inputFocused: {
    borderColor: Palette.primary,
    borderWidth: 1.5,
    backgroundColor: Palette.surface,
  },
  inputError: { borderColor: Palette.danger, backgroundColor: '#FFF5F5' },
  fieldError: { color: Palette.danger, fontSize: 12, fontWeight: '500', marginTop: 4 },
  button: {
    backgroundColor: Palette.primary,
    borderRadius: Radii.md + 2,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 26,
    ...Shadows.primaryButton,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
