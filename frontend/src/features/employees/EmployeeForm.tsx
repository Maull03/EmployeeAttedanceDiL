import { ScrollView, StyleSheet } from 'react-native';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import type { Employee } from '@/api/types';
import { Button } from '@/components/Button';
import { TextField } from '@/components/TextField';
import { Space } from '@/constants/theme';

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
      <Controller
        control={control}
        name="employee_code"
        render={({ field: { onChange, onBlur, value } }) => (
          <TextField
            label="Kode Karyawan *"
            placeholder="Contoh: EMP001"
            autoCapitalize="characters"
            value={value}
            onBlur={onBlur}
            onChangeText={onChange}
            editable={!loading && !isEdit}
            error={errors.employee_code?.message}
          />
        )}
      />

      <Controller
        control={control}
        name="full_name"
        render={({ field: { onChange, onBlur, value } }) => (
          <TextField
            label="Nama Lengkap *"
            placeholder="Nama lengkap karyawan"
            value={value}
            onBlur={onBlur}
            onChangeText={onChange}
            editable={!loading}
            error={errors.full_name?.message}
          />
        )}
      />

      <Controller
        control={control}
        name="position"
        render={({ field: { onChange, onBlur, value } }) => (
          <TextField
            label="Jabatan"
            placeholder="Jabatan atau divisi (opsional)"
            value={value ?? ''}
            onBlur={onBlur}
            onChangeText={onChange}
            editable={!loading}
          />
        )}
      />

      <Button
        title={isEdit ? 'Perbarui Data Karyawan' : 'Simpan Karyawan'}
        onPress={() => handleSubmit(onSubmit)()}
        loading={loading}
        style={styles.submitBtn}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: Space.lg,
  },
  submitBtn: {
    marginTop: Space.md,
  },
});
