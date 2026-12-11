import {
  View,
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
import { SegmentedControl } from '@/components/SegmentedControl';
import { AdminPalette, Hairline, Radius, Space } from '@/constants/theme';
import { EmployeeCard } from '@/features/employees/EmployeeCard';

type StatusFilter = 'active' | 'inactive' | 'all';

const FILTER_OPTIONS = [
  { key: 'active', label: 'Aktif' },
  { key: 'inactive', label: 'Nonaktif' },
  { key: 'all', label: 'Semua' },
] as const;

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
        title="Karyawan"
        subtitle={`${employees.length} orang`}
        right={
          <TouchableOpacity
            style={styles.addButton}
            onPress={() => router.push('/admin/employees/new')}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Tambah karyawan baru"
          >
            <Icon name="plus" size={20} color="#FFFFFF" />
          </TouchableOpacity>
        }
        bottom={
          <View style={styles.controls}>
            <View style={styles.searchWrap}>
              <Icon name="search" size={16} color={AdminPalette.textSecondary} />
              <TextInput
                style={styles.searchInput}
                placeholder="Cari nama atau kode karyawan"
                placeholderTextColor={AdminPalette.textSecondary}
                value={search}
                onChangeText={setSearch}
                clearButtonMode="while-editing"
                returnKeyType="search"
              />
            </View>

            <SegmentedControl
              options={FILTER_OPTIONS}
              value={statusFilter}
              onChange={setStatusFilter}
            />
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
          title={search ? 'Tidak ada hasil' : 'Belum ada karyawan'}
          description={
            search
              ? `Tidak ditemukan karyawan untuk "${search}".`
              : 'Tambahkan karyawan untuk mulai mendaftarkan data wajah.'
          }
          actionLabel={!search ? 'Tambah Karyawan' : undefined}
          onAction={!search ? () => router.push('/admin/employees/new') : undefined}
        />
      ) : (
        <FlatList
          data={employees}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          renderItem={({ item, index }) => {
            const isFirst = index === 0;
            const isLast = index === employees.length - 1;
            return (
              <View
                style={[
                  styles.rowContainer,
                  isFirst && styles.rowFirst,
                  isLast && styles.rowLast,
                ]}
              >
                <EmployeeCard
                  employee={item}
                  onPress={() =>
                    router.push(
                      `/admin/employees/${item.id}` as `/admin/employees/${string}`,
                    )
                  }
                />
              </View>
            );
          }}
          ItemSeparatorComponent={() => (
            <View style={styles.separatorTrack}>
              <View style={styles.separatorLine} />
            </View>
          )}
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
    width: 38,
    height: 38,
    borderRadius: 19,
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
    backgroundColor: AdminPalette.surfaceSubtle,
    borderRadius: Radius.sm,
    paddingHorizontal: Space.md,
    minHeight: 40,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: AdminPalette.text,
    paddingVertical: Space.xs + 2,
  },
  listContent: {
    paddingHorizontal: Space.lg,
    paddingTop: Space.md,
    paddingBottom: Space.xxl,
  },
  rowContainer: {
    overflow: 'hidden',
    backgroundColor: AdminPalette.surface,
  },
  rowFirst: {
    borderTopLeftRadius: Radius.lg,
    borderTopRightRadius: Radius.lg,
  },
  rowLast: {
    borderBottomLeftRadius: Radius.lg,
    borderBottomRightRadius: Radius.lg,
  },
  separatorTrack: {
    backgroundColor: AdminPalette.surface,
  },
  separatorLine: {
    height: Hairline,
    backgroundColor: AdminPalette.separator,
    marginLeft: 68,
  },
});
