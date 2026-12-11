import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  StatusBar,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';

import { getTodayAttendance } from '@/api/attendance';
import { getEmployees } from '@/api/employees';
import { getHealth } from '@/api/health';
import { Badge } from '@/components/Badge';
import { Card } from '@/components/Card';
import { Icon } from '@/components/Icon';
import { Loading } from '@/components/Loading';
import { ScreenHeader } from '@/components/ScreenHeader';
import {
  AdminPalette,
  Hairline,
  Radius,
  SemanticPalette,
  Space,
  Typography,
} from '@/constants/theme';
import { formatWIBClock } from '@/lib/time';
import { useSettingsStore } from '@/store/settings';
import { useTestModeStore } from '@/store/testMode';

export default function AdminDashboardScreen() {
  const baseUrl = useSettingsStore((s) => s.baseUrl);
  const testMode = useTestModeStore((s) => s.isActive);
  const testConfig = useTestModeStore((s) => s.config);

  const healthQuery = useQuery({
    queryKey: ['health', baseUrl],
    queryFn: getHealth,
    refetchInterval: 30_000,
  });

  const todayQuery = useQuery({
    queryKey: ['today-attendance'],
    queryFn: getTodayAttendance,
  });

  const employeesQuery = useQuery({
    queryKey: ['employees', '', 'active'],
    queryFn: () => getEmployees({ active: true }),
  });

  const isLoading = todayQuery.isLoading && employeesQuery.isLoading;
  const isRefreshing =
    todayQuery.isRefetching || employeesQuery.isRefetching || healthQuery.isRefetching;

  const handleRefresh = () => {
    healthQuery.refetch();
    todayQuery.refetch();
    employeesQuery.refetch();
  };

  const todayRows = todayQuery.data ?? [];
  const activeEmployees = employeesQuery.data ?? [];

  const totalActive = activeEmployees.length || todayRows.length;
  const checkedInRows = todayRows.filter((r) => r.check_in_at !== null);
  const checkedOutRows = todayRows.filter((r) => r.check_out_at !== null);
  const pendingOutCount = checkedInRows.length - checkedOutRows.length;
  const notPresentCount = Math.max(0, totalActive - checkedInRows.length);

  const registeredFaceCount = activeEmployees.filter((e) => e.face_registered).length;
  const missingFaceCount = Math.max(0, activeEmployees.length - registeredFaceCount);

  const attendanceRatio =
    totalActive > 0 ? Math.min(1, checkedInRows.length / totalActive) : 0;

  const recentActivity = [...checkedInRows]
    .sort((a, b) => {
      const tA = a.check_out_at ?? a.check_in_at ?? '';
      const tB = b.check_out_at ?? b.check_in_at ?? '';
      return tB.localeCompare(tA);
    })
    .slice(0, 6);

  const health = healthQuery.data;
  const serverOk = !!health && !healthQuery.isError;
  const allModelsOk =
    serverOk && health.models.yolo && health.models.landmarks && health.models.facenet;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />

      <ScreenHeader
        title="Ringkasan"
        subtitle="Operasional hari ini"
        right={
          <TouchableOpacity
            style={styles.kioskAction}
            onPress={() => router.replace('/')}
            activeOpacity={0.7}
          >
            <Icon name="scan" size={16} color={AdminPalette.primary} />
            <Text style={styles.kioskActionText}>Kiosk</Text>
          </TouchableOpacity>
        }
      />

      {isLoading ? (
        <Loading text="Memuat ringkasan…" />
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              tintColor={AdminPalette.primary}
            />
          }
        >
          {testMode ? (
            <TouchableOpacity
              style={styles.alertBanner}
              onPress={() => router.push('/admin/(tabs)/evaluation')}
              activeOpacity={0.8}
            >
              <Icon name="alert" size={18} color={SemanticPalette.warningText} />
              <View style={styles.alertCopy}>
                <Text style={styles.alertTitle}>Mode Pengujian Biometrik Aktif</Text>
                <Text style={styles.alertSub}>
                  {testConfig.scenario} · {testConfig.variant} (dry_run)
                </Text>
              </View>
              <Icon name="chevronRight" size={16} color={SemanticPalette.warningText} />
            </TouchableOpacity>
          ) : null}

          {/* Apple Health inspired summary hero */}
          <Text style={styles.sectionTitle}>Kehadiran Hari Ini</Text>
          <Card variant="elevated" style={styles.healthCard}>
            <View style={styles.healthTop}>
              <View>
                <Text style={styles.heroLabel}>Karyawan Hadir (WIB)</Text>
                <Text style={[styles.heroFigure, Typography.tabular]}>
                  {checkedInRows.length}
                  <Text style={styles.heroTotal}> / {totalActive}</Text>
                </Text>
              </View>
              <Badge
                label={`${Math.round(attendanceRatio * 100)}%`}
                tone={attendanceRatio > 0 ? 'info' : 'neutral'}
              />
            </View>

            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${Math.round(attendanceRatio * 100)}%` },
                ]}
              />
            </View>

            <View style={styles.inlineMetrics}>
              <InlineStat label="Bertugas" value={pendingOutCount} />
              <InlineStat label="Pulang" value={checkedOutRows.length} />
              <InlineStat label="Belum Masuk" value={notPresentCount} />
            </View>
          </Card>

          {/* Apple Settings style grouped rows for Directory & System */}
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Kesiapan Operasional</Text>
            <TouchableOpacity
              onPress={() => router.push('/admin/(tabs)/employees')}
              activeOpacity={0.7}
            >
              <Text style={styles.linkText}>Kelola</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.groupedSection}>
            <GroupedRow
              label="Karyawan Aktif"
              value={String(totalActive)}
              onPress={() => router.push('/admin/(tabs)/employees')}
            />
            <View style={styles.insetDivider} />
            <GroupedRow
              label="Wajah Terdaftar"
              value={`${registeredFaceCount} karyawan`}
              valueColor={SemanticPalette.successText}
              onPress={() => router.push('/admin/(tabs)/employees')}
            />
            <View style={styles.insetDivider} />
            <GroupedRow
              label="Belum Registrasi Wajah"
              value={String(missingFaceCount)}
              valueColor={
                missingFaceCount > 0
                  ? SemanticPalette.warningText
                  : AdminPalette.textSecondary
              }
              onPress={() => router.push('/admin/(tabs)/employees')}
            />
            <View style={styles.insetDivider} />
            <GroupedRow
              label="Pipeline AI Server"
              value={
                allModelsOk
                  ? '3/3 Aktif'
                  : serverOk
                    ? 'Sebagian'
                    : 'Offline'
              }
              valueColor={
                allModelsOk
                  ? SemanticPalette.successText
                  : serverOk
                    ? SemanticPalette.warningText
                    : SemanticPalette.dangerText
              }
              onPress={() => router.push('/admin/(tabs)/settings')}
            />
          </View>

          {/* Recent today activity */}
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Aktivitas Hari Ini</Text>
            <TouchableOpacity
              onPress={() => router.push('/admin/(tabs)/reports')}
              activeOpacity={0.7}
            >
              <Text style={styles.linkText}>Rekap</Text>
            </TouchableOpacity>
          </View>

          {recentActivity.length === 0 ? (
            <View style={styles.groupedSection}>
              <View style={styles.emptyRow}>
                <Text style={styles.emptyTitle}>Belum ada transaksi absensi hari ini</Text>
                <Text style={styles.emptyDesc}>
                  Aktivitas check-in dan check-out karyawan akan muncul secara otomatis.
                </Text>
              </View>
            </View>
          ) : (
            <View style={styles.groupedSection}>
              {recentActivity.map((item, idx) => {
                const hasOut = item.check_out_at !== null;
                return (
                  <View key={item.employee_id}>
                    {idx > 0 ? <View style={styles.activityDivider} /> : null}
                    <View style={styles.activityRow}>
                      <View style={styles.activityAvatar}>
                        <Text style={styles.activityAvatarText}>
                          {item.full_name.charAt(0).toUpperCase()}
                        </Text>
                      </View>
                      <View style={styles.activityInfo}>
                        <Text style={styles.activityName} numberOfLines={1}>
                          {item.full_name}
                        </Text>
                        <Text style={styles.activityMeta}>
                          {item.employee_code}
                        </Text>
                      </View>
                      <View style={styles.activityTimes}>
                        <Text style={[styles.timeLine, Typography.tabular]}>
                          Masuk {formatWIBClock(item.check_in_at)}
                        </Text>
                        <Text
                          style={[
                            styles.timeSub,
                            Typography.tabular,
                            hasOut && { color: AdminPalette.primary },
                          ]}
                        >
                          {hasOut
                            ? `Pulang ${formatWIBClock(item.check_out_at)}`
                            : 'Bertugas'}
                        </Text>
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

function InlineStat({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.inlineStat}>
      <Text style={[styles.inlineValue, Typography.tabular]}>{value}</Text>
      <Text style={styles.inlineLabel}>{label}</Text>
    </View>
  );
}

function GroupedRow({
  label,
  value,
  valueColor = AdminPalette.textSecondary,
  onPress,
}: {
  label: string;
  value: string;
  valueColor?: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={styles.groupedRow}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <Text style={styles.groupedLabel}>{label}</Text>
      <View style={styles.groupedRight}>
        <Text style={[styles.groupedValue, Typography.tabular, { color: valueColor }]}>
          {value}
        </Text>
        <Icon name="chevronRight" size={16} color={AdminPalette.textMuted} />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: AdminPalette.background,
  },
  kioskAction: {
    minHeight: 38,
    paddingHorizontal: Space.md,
    borderRadius: Radius.pill,
    backgroundColor: AdminPalette.primaryMuted,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  kioskActionText: {
    fontSize: 13,
    fontWeight: '600',
    color: AdminPalette.primary,
  },
  content: {
    paddingHorizontal: Space.lg,
    paddingTop: Space.md,
    paddingBottom: Space.xxl,
  },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    backgroundColor: SemanticPalette.warningTint,
    borderRadius: Radius.md,
    padding: Space.md,
    marginBottom: Space.lg,
  },
  alertCopy: {
    flex: 1,
  },
  alertTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: SemanticPalette.warningText,
  },
  alertSub: {
    fontSize: 12,
    color: AdminPalette.textSecondary,
    marginTop: 1,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Space.lg,
    marginBottom: Space.sm,
  },
  sectionTitle: {
    ...Typography.sectionHeader,
    marginBottom: Space.sm,
  },
  linkText: {
    fontSize: 14,
    fontWeight: '500',
    color: AdminPalette.primary,
    marginBottom: Space.sm,
  },
  healthCard: {
    borderRadius: Radius.lg,
    gap: Space.md,
  },
  healthTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  heroLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: AdminPalette.textSecondary,
    marginBottom: 2,
  },
  heroFigure: {
    fontSize: 32,
    fontWeight: '700',
    color: AdminPalette.text,
    letterSpacing: -0.5,
  },
  heroTotal: {
    fontSize: 20,
    fontWeight: '500',
    color: AdminPalette.textSecondary,
  },
  progressTrack: {
    height: 6,
    backgroundColor: AdminPalette.surfaceMuted,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: AdminPalette.primary,
    borderRadius: 3,
  },
  inlineMetrics: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: Hairline,
    borderTopColor: AdminPalette.separator,
    paddingTop: Space.md,
  },
  inlineStat: {
    flex: 1,
    alignItems: 'center',
  },
  inlineValue: {
    fontSize: 18,
    fontWeight: '600',
    color: AdminPalette.text,
  },
  inlineLabel: {
    fontSize: 12,
    color: AdminPalette.textSecondary,
    marginTop: 2,
  },
  groupedSection: {
    backgroundColor: AdminPalette.surface,
    borderRadius: Radius.lg,
    overflow: 'hidden',
  },
  groupedRow: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
  },
  groupedLabel: {
    fontSize: 15,
    fontWeight: '400',
    color: AdminPalette.text,
  },
  groupedRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
  },
  groupedValue: {
    fontSize: 15,
    fontWeight: '500',
  },
  insetDivider: {
    height: Hairline,
    backgroundColor: AdminPalette.separator,
    marginLeft: Space.lg,
  },
  emptyRow: {
    padding: Space.lg,
    alignItems: 'center',
    gap: 4,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: AdminPalette.text,
    textAlign: 'center',
  },
  emptyDesc: {
    fontSize: 13,
    color: AdminPalette.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  activityDivider: {
    height: Hairline,
    backgroundColor: AdminPalette.separator,
    marginLeft: 68,
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
    gap: Space.md,
  },
  activityAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: AdminPalette.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityAvatarText: {
    fontSize: 15,
    fontWeight: '600',
    color: AdminPalette.primary,
  },
  activityInfo: {
    flex: 1,
  },
  activityName: {
    fontSize: 15,
    fontWeight: '500',
    color: AdminPalette.text,
  },
  activityMeta: {
    fontSize: 13,
    color: AdminPalette.textSecondary,
  },
  activityTimes: {
    alignItems: 'flex-end',
  },
  timeLine: {
    fontSize: 14,
    fontWeight: '600',
    color: AdminPalette.text,
  },
  timeSub: {
    fontSize: 12,
    color: AdminPalette.textSecondary,
    marginTop: 1,
  },
});
