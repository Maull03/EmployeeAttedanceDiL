import { View, Text, StyleSheet, Alert, ScrollView } from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';

import { getEmployee, updateEmployee, deactivateEmployee } from '@/api/employees';
import { Badge } from '@/components/Badge';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { ErrorState } from '@/components/ErrorState';
import { Icon } from '@/components/Icon';
import { Loading } from '@/components/Loading';
import {
  AdminPalette,
  Radius,
  SemanticPalette,
  Space,
  Typography,
} from '@/constants/theme';
import { EmployeeForm, type EmployeeFormValues } from '@/features/employees/EmployeeForm';
import { getErrorMessage } from '@/lib/errors';

export default function EmployeeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const employeeId = Number(id);
  const queryClient = useQueryClient();

  const { data: employee, isLoading, isError, refetch } = useQuery({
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
    return <Loading text="Memuat detail karyawan…" />;
  }

  if (isError || !employee) {
    return (
      <ErrorState
        message="Gagal memuat detail karyawan."
        onRetry={() => refetch()}
      />
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {!employee.is_active ? (
        <View style={styles.inactiveBanner}>
          <Icon name="alert" size={16} color={SemanticPalette.danger} />
          <Text style={styles.inactiveBannerText}>
            Karyawan sedang berstatus nonaktif
          </Text>
        </View>
      ) : null}

      {/* Biometric identity overview card */}
      <Card style={styles.bioCard}>
        <View style={styles.bioHeader}>
          <View style={styles.bioAvatar}>
            <Text style={styles.bioAvatarText}>
              {employee.full_name.charAt(0).toUpperCase()}
            </Text>
          </View>
          <View style={styles.bioInfo}>
            <Text style={Typography.titleMedium} numberOfLines={1}>
              {employee.full_name}
            </Text>
            <Text style={styles.bioCode}>
              {employee.employee_code}
              {employee.position ? ` · ${employee.position}` : ''}
            </Text>
          </View>
          <Badge
            label={employee.face_registered ? `${employee.face_samples} Pose` : 'Belum Daftar'}
            tone={employee.face_registered ? 'success' : 'warning'}
          />
        </View>

        <Button
          title={employee.face_registered ? 'Perbarui Data Wajah (5 Pose)' : 'Registrasi Wajah (5 Pose)'}
          icon="camera"
          variant="accent"
          onPress={() =>
            router.push(
              `/admin/employees/${employeeId}/register-face` as `/admin/employees/${string}/register-face`,
            )
          }
          style={styles.faceButton}
        />
      </Card>

      {/* Editable profile details */}
      <Card style={styles.formCard}>
        <Text style={styles.sectionTitle}>Informasi Profil</Text>
        <EmployeeForm
          defaultValues={employee}
          onSubmit={(data) => updateMutation.mutate(data)}
          loading={updateMutation.isPending}
          isEdit
        />
      </Card>

      {/* Account lifecycle */}
      <View style={styles.actions}>
        {employee.is_active ? (
          <Button
            title="Nonaktifkan Karyawan"
            variant="secondary"
            onPress={handleDeactivate}
            loading={deactivateMutation.isPending}
            style={styles.deactivateBorder}
          />
        ) : (
          <Button
            title="Aktifkan Kembali"
            icon="check"
            variant="accent"
            onPress={() => reactivateMutation.mutate()}
            loading={reactivateMutation.isPending}
          />
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: AdminPalette.background,
  },
  content: {
    padding: Space.lg,
    paddingBottom: Space.xxl,
    gap: Space.md,
  },
  inactiveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    backgroundColor: SemanticPalette.dangerTint,
    borderColor: SemanticPalette.dangerBorder,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Space.md,
  },
  inactiveBannerText: {
    color: SemanticPalette.danger,
    fontWeight: '600',
    fontSize: 13,
  },
  bioCard: {
    gap: Space.md,
  },
  bioHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  bioAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: AdminPalette.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bioAvatarText: {
    fontSize: 19,
    fontWeight: '700',
    color: AdminPalette.primary,
  },
  bioInfo: {
    flex: 1,
    gap: 2,
  },
  bioCode: {
    fontSize: 13,
    color: AdminPalette.textSecondary,
  },
  faceButton: {
    marginTop: Space.xs,
  },
  formCard: {
    padding: 0,
    overflow: 'hidden',
  },
  sectionTitle: {
    ...Typography.sectionLabel,
    paddingHorizontal: Space.lg,
    paddingTop: Space.lg,
  },
  actions: {
    marginTop: Space.xs,
  },
  deactivateBorder: {
    borderColor: SemanticPalette.dangerBorder,
  },
});
