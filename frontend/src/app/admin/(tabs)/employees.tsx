import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import { getEmployees } from '@/api/employees';
import type { Employee } from '@/api/types';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { Icon } from '@/components/Icon';
import { Loading } from '@/components/Loading';
import { ScreenHeader } from '@/components/ScreenHeader';
import { AdminPalette, Radius, Space, Typography } from '@/constants/theme';
import { EmployeeCard } from '@/features/employees/EmployeeCard';

type StatusFilter = 'active' | 'inactive' | 'all';

export default function EmployeesScreen() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');

  const activeParam =
    statusFilter === 'all' ? undefined : statusFilter === 'active';

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['employees', search, statusFilter],
    queryFn: () => getEmployees({ search, active: activeParam }),
  });

  const employees: Employee[] = data ?? [];

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />

      <ScreenHeader
        title="Direktori Karyawan"
        subtitle={`${employees.length} karyawan ditampilkan`}
        right={
          <TouchableOpacity
            style={styles.addButton}
            onPress={() => router.push('/admin/employees/new')}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Tambah karyawan baru"
          >
            <Icon name="plus" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        }
        bottom={
          <View style={styles.controls}>
            <View style={styles.searchWrap}>
              <Icon name="search" size={16} color={AdminPalette.textMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder="Cari nama atau kode karyawan…"
                placeholderTextColor={AdminPalette.textMuted}
                value={search}
                onChangeText={setSearch}
                clearButtonMode="while-editing"
                returnKeyType="search"
              />
            </View>

            <View style={styles.filterRow}>
              {(
                [
                  { key: 'active', label: 'Aktif' },
                  { key: 'inactive', label: 'Nonaktif' },
                  { key: 'all', label: 'Semua' },
                ] as const
              ).map((opt) => {
                const isSelected = statusFilter === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    style={[
                      styles.filterChip,
                      isSelected && styles.filterChipActive,
                    ]}
                    onPress={() => setStatusFilter(opt.key)}
                    activeOpacity={0.75}
                  >
                    <Text
                      style={[
                        styles.filterText,
                        isSelected && styles.filterTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        }
      />

      {isLoading ? (
        <Loading text="Memuat direktori karyawan…" />
      ) : isError ? (
        <ErrorState
          message="Gagal memuat daftar karyawan."
          onRetry={() => refetch()}
        />
      ) : employees.length === 0 ? (
        <EmptyState
          icon="users"
          title={search ? 'Tidak ada hasil pencarian' : 'Belum ada karyawan'}
          description={
            search
              ? `Tidak ditemukan karyawan untuk kata kunci "${search}".`
              : 'Tambahkan karyawan baru untuk mendaftarkan data wajah absensi.'
          }
          actionLabel={!search ? 'Tambah Karyawan' : undefined}
          onAction={!search ? () => router.push('/admin/employees/new') : undefined}
        />
      ) : (
        <FlatList
          data={employees}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <EmployeeCard
              employee={item}
              onPress={() =>
                router.push(
                  `/admin/employees/${item.id}` as `/admin/employees/${string}`,
                )
              }
            />
          )}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: AdminPalette.background,
  },
  addButton: {
    backgroundColor: AdminPalette.primary,
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  controls: {
    gap: Space.sm + 2,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    backgroundColor: AdminPalette.background,
    borderWidth: 1,
    borderColor: AdminPalette.border,
    borderRadius: Radius.md,
    paddingHorizontal: Space.md,
    minHeight: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: AdminPalette.text,
    paddingVertical: Space.sm,
  },
  filterRow: {
    flexDirection: 'row',
    backgroundColor: AdminPalette.surfaceMuted,
    borderRadius: Radius.sm,
    padding: 3,
    gap: 3,
  },
  filterChip: {
    flex: 1,
    minHeight: 36,
    borderRadius: Radius.sm - 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterChipActive: {
    backgroundColor: AdminPalette.surface,
    borderWidth: 1,
    borderColor: AdminPalette.border,
  },
  filterText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: AdminPalette.textSecondary,
  },
  filterTextActive: {
    color: AdminPalette.primary,
  },
  list: {
    padding: Space.lg,
    paddingBottom: Space.xxl,
  },
  separator: {
    height: Space.sm + 2,
  },
});
