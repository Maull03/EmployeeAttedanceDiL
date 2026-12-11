import { Ionicons } from '@expo/vector-icons';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';

import { getEmployee, updateEmployee, deactivateEmployee } from '@/api/employees';
import { Palette, Radii, Shadows } from '@/constants/theme';
import { EmployeeForm, type EmployeeFormValues } from '@/features/employees/EmployeeForm';
import { getErrorMessage } from '@/lib/errors';

export default function EmployeeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const employeeId = Number(id);
  const queryClient = useQueryClient();

  const { data: employee, isLoading, isError } = useQuery({
    queryKey: ['employee', employeeId],
    queryFn: () => getEmployee(employeeId),
    enabled: !isNaN(employeeId),
  });

  const updateMutation = useMutation({
    mutationFn: (data: EmployeeFormValues) =>
      updateEmployee(employeeId, {
        full_name: data.full_name,
        position: data.position,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['employee', employeeId] });
      Alert.alert('Berhasil', 'Data karyawan diperbarui.');
    },
    onError: (err: unknown) => {
      Alert.alert('Error', getErrorMessage(err));
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: () => deactivateEmployee(employeeId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['employee', employeeId] });
      router.back();
    },
    onError: (err: unknown) => {
      Alert.alert('Error', getErrorMessage(err));
    },
  });

  const reactivateMutation = useMutation({
    mutationFn: () => updateEmployee(employeeId, { is_active: true }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['employee', employeeId] });
      Alert.alert('Berhasil', 'Karyawan diaktifkan kembali.');
    },
    onError: (err: unknown) => {
      Alert.alert('Error', getErrorMessage(err));
    },
  });

  const handleDeactivate = () => {
    Alert.alert(
      'Nonaktifkan Karyawan',
      `Apakah Anda yakin ingin menonaktifkan ${employee?.full_name ?? 'karyawan ini'}?`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Nonaktifkan',
          style: 'destructive',
          onPress: () => deactivateMutation.mutate(),
        },
      ],
    );
  };

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Palette.primary} />
      </View>
    );
  }

  if (isError || !employee) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>Gagal memuat data karyawan.</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.innerWrap}>
        {/* Status badge */}
        {!employee.is_active && (
          <View style={styles.inactiveBanner}>
            <Ionicons name="warning-outline" size={18} color={Palette.danger} />
            <Text style={styles.inactiveBannerText}>Karyawan Nonaktif</Text>
          </View>
        )}

        {/* Form edit */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Informasi Karyawan</Text>
          <EmployeeForm
            defaultValues={employee}
            onSubmit={(data) => updateMutation.mutate(data)}
            loading={updateMutation.isPending}
            isEdit
          />
        </View>

        {/* Action buttons */}
        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.faceButton}
            onPress={() =>
              router.push(
                `/admin/employees/${employeeId}/register-face` as `/admin/employees/${string}/register-face`,
              )
            }
            activeOpacity={0.85}
          >
            <Ionicons name="camera-outline" size={19} color="#FFFFFF" />
            <Text style={styles.faceButtonText}>Registrasi Wajah</Text>
          </TouchableOpacity>

          {employee.is_active ? (
            <TouchableOpacity
              style={[
                styles.deactivateButton,
                deactivateMutation.isPending && styles.buttonDisabled,
              ]}
              onPress={handleDeactivate}
              disabled={deactivateMutation.isPending}
              activeOpacity={0.8}
            >
              {deactivateMutation.isPending ? (
                <ActivityIndicator color={Palette.danger} />
              ) : (
                <Text style={styles.deactivateButtonText}>Nonaktifkan</Text>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[
                styles.reactivateButton,
                reactivateMutation.isPending && styles.buttonDisabled,
              ]}
              onPress={() => reactivateMutation.mutate()}
              disabled={reactivateMutation.isPending}
              activeOpacity={0.8}
            >
              {reactivateMutation.isPending ? (
                <ActivityIndicator color={Palette.successBright} />
              ) : (
                <View style={styles.btnRow}>
                  <Ionicons name="checkmark-circle-outline" size={18} color={Palette.success} />
                  <Text style={styles.reactivateButtonText}>Aktifkan Kembali</Text>
                </View>
              )}
            </TouchableOpacity>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Palette.canvas },
  content: { padding: 16, paddingBottom: 40 },
  innerWrap: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: Palette.canvas,
  },
  errorText: { fontSize: 15, color: Palette.danger, textAlign: 'center' },
  inactiveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Palette.dangerSoft,
    borderColor: Palette.dangerBorder,
    borderWidth: 1,
    marginBottom: 14,
    borderRadius: Radii.md,
    padding: 12,
  },
  inactiveBannerText: {
    color: Palette.danger,
    fontWeight: '700',
    fontSize: 13,
  },
  section: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Palette.border,
    overflow: 'hidden',
    ...Shadows.card,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Palette.textPrimary,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 2,
  },
  actions: {
    paddingTop: 16,
    gap: 12,
  },
  faceButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Palette.primary,
    borderRadius: Radii.md,
    paddingVertical: 15,
    alignItems: 'center',
    ...Shadows.primaryButton,
  },
  faceButtonText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 15,
  },
  deactivateButton: {
    backgroundColor: Palette.dangerSoft,
    borderWidth: 1,
    borderColor: Palette.dangerBorder,
    borderRadius: Radii.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  deactivateButtonText: {
    color: Palette.danger,
    fontWeight: '700',
    fontSize: 15,
  },
  reactivateButton: {
    backgroundColor: Palette.successSoft,
    borderWidth: 1,
    borderColor: Palette.successBorder,
    borderRadius: Radii.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  btnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  reactivateButtonText: {
    color: Palette.success,
    fontWeight: '700',
    fontSize: 15,
  },
  buttonDisabled: { opacity: 0.5 },
});
