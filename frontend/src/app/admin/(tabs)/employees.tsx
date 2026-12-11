import { Ionicons } from '@expo/vector-icons';
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  StatusBar,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import { getEmployees } from '@/api/employees';
import { Palette, Radii, Shadows } from '@/constants/theme';
import { EmployeeCard } from '@/features/employees/EmployeeCard';
import type { Employee } from '@/api/types';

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

      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerInner}>
          <View>
            <Text style={styles.title}>Karyawan</Text>
            <Text style={styles.headerSub}>
              {employees.length} data ditampilkan
            </Text>
          </View>
          <TouchableOpacity
            style={styles.addButton}
            onPress={() => router.push('/admin/employees/new')}
            activeOpacity={0.85}
            accessibilityLabel="Tambah Karyawan"
          >
            <Ionicons name="add" size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Search & Filter */}
      <View style={styles.searchContainer}>
        <View style={styles.searchInner}>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={18} color={Palette.textSubtle} />
            <TextInput
              style={styles.searchInput}
              placeholder="Cari nama atau kode karyawan…"
              placeholderTextColor={Palette.textSubtle}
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
            ).map((opt) => (
              <TouchableOpacity
                key={opt.key}
                style={[
                  styles.filterChip,
                  statusFilter === opt.key && styles.filterChipActive,
                ]}
                onPress={() => setStatusFilter(opt.key)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.filterText,
                    statusFilter === opt.key && styles.filterTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>

      {/* States */}
      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Palette.primary} />
          <Text style={styles.stateText}>Memuat data karyawan…</Text>
        </View>
      ) : isError ? (
        <View style={styles.center}>
          <View style={styles.stateIconWrap}>
            <Ionicons name="alert-circle-outline" size={28} color={Palette.danger} />
          </View>
          <Text style={styles.errorText}>Gagal memuat data.</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => refetch()}>
            <Text style={styles.retryText}>Coba lagi</Text>
          </TouchableOpacity>
        </View>
      ) : employees.length === 0 ? (
        <View style={styles.center}>
          <View style={styles.emptyIconCircle}>
            <Ionicons name="people-outline" size={30} color={Palette.primary} />
          </View>
          <Text style={styles.emptyTitle}>
            {search ? 'Tidak Ditemukan' : 'Belum Ada Karyawan'}
          </Text>
          <Text style={styles.stateText}>
            {search ? 'Tidak ada karyawan yang cocok dengan pencarian.' : 'Tambahkan karyawan baru menggunakan tombol + di atas.'}
          </Text>
        </View>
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
  container: { flex: 1, backgroundColor: Palette.canvas },
  header: {
    backgroundColor: Palette.surface,
    paddingHorizontal: 16,
    paddingTop: 52,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
  },
  headerInner: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontSize: 22, fontWeight: '800', color: Palette.textPrimary, letterSpacing: -0.3 },
  headerSub: {
    fontSize: 12,
    fontWeight: '500',
    color: Palette.textMuted,
    marginTop: 2,
  },
  addButton: {
    backgroundColor: Palette.primary,
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    ...Shadows.primaryButton,
  },
  searchContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: Palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
  },
  searchInner: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 11,
    fontSize: 15,
    color: Palette.textPrimary,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  filterChipActive: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  filterText: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.textMuted,
  },
  filterTextActive: {
    color: Palette.textInverse,
  },
  list: {
    padding: 16,
    paddingBottom: 112,
    width: '100%',
    maxWidth: 752,
    alignSelf: 'center',
  },
  separator: { height: 10 },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    paddingBottom: 112,
    gap: 10,
  },
  stateIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Palette.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Palette.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: Palette.textPrimary },
  stateText: { fontSize: 13, color: Palette.textMuted, textAlign: 'center', maxWidth: 280 },
  errorText: { fontSize: 15, color: Palette.danger, textAlign: 'center', fontWeight: '600' },
  retryButton: {
    backgroundColor: Palette.primary,
    borderRadius: Radii.md,
    paddingVertical: 10,
    paddingHorizontal: 24,
    marginTop: 4,
  },
  retryText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
