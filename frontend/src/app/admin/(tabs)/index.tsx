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
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { Loading } from '@/components/Loading';
import { ScreenHeader } from '@/components/ScreenHeader';
import {
  AdminPalette,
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
        title="Ringkasan Operasional"
        subtitle="Pantauan kehadiran dan kesiapan sistem"
        right={
          <TouchableOpacity
            style={styles.kioskChip}
            onPress={() => router.replace('/')}
            activeOpacity={0.75}
          >
            <Icon name="scan" size={14} color={AdminPalette.primary} />
            <Text style={styles.kioskChipText}>Kiosk</Text>
          </TouchableOpacity>
        }
      />

      {isLoading ? (
        <Loading text="Memuat ringkasan operasional…" />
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
          {/* Test mode alert */}
          {testMode ? (
            <TouchableOpacity
              style={styles.alertBanner}
              onPress={() => router.push('/admin/(tabs)/evaluation')}
              activeOpacity={0.8}
            >
              <Icon name="alert" size={18} color={SemanticPalette.warning} />
              <View style={styles.alertCopy}>
                <Text style={styles.alertTitle}>Mode Pengujian Biometrik Aktif</Text>
                <Text style={styles.alertSub}>
                  {testConfig.scenario} · {testConfig.variant} (dry_run tidak mencatat absensi)
                </Text>
              </View>
              <Icon name="chevronRight" size={16} color={SemanticPalette.warning} />
            </TouchableOpacity>
          ) : null}

          {/* Server & AI operational health */}
          <Card style={styles.cardSpacing}>
            <View style={styles.cardHeaderRow}>
              <Text style={Typography.sectionLabel}>Status Sistem</Text>
              <Badge
                label={
                  allModelsOk
                    ? 'Siap Verifikasi'
                    : serverOk
                      ? 'Model Belum Lengkap'
                      : 'Terputus'
                }
                tone={allModelsOk ? 'success' : serverOk ? 'warning' : 'danger'}
              />
            </View>

            <View style={styles.modelRow}>
              <ModelIndicator label="YOLOv8" ready={!!health?.models.yolo} />
              <ModelIndicator label="FaceLandmarker" ready={!!health?.models.landmarks} />
              <ModelIndicator label="FaceNet 512d" ready={!!health?.models.facenet} />
            </View>
          </Card>

          {/* Today attendance progress */}
          <Card style={styles.cardSpacing}>
            <View style={styles.cardHeaderRow}>
              <Text style={Typography.sectionLabel}>Kehadiran Hari Ini (WIB)</Text>
              <Text style={[styles.ratioText, Typography.tabular]}>
                {checkedInRows.length} / {totalActive}
              </Text>
            </View>

            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${Math.round(attendanceRatio * 100)}%` },
                ]}
              />
            </View>

            <View style={styles.metricsSplit}>
              <MetricTile
                label="Sudah Masuk"
                value={checkedInRows.length}
                tone={SemanticPalette.success}
              />
              <View style={styles.metricDivider} />
              <MetricTile
                label="Masih Bertugas"
                value={pendingOutCount}
                tone={AdminPalette.primary}
              />
              <View style={styles.metricDivider} />
              <MetricTile
                label="Sudah Pulang"
                value={checkedOutRows.length}
                tone={AdminPalette.accent}
              />
              <View style={styles.metricDivider} />
              <MetricTile
                label="Belum Masuk"
                value={notPresentCount}
                tone={AdminPalette.textSecondary}
              />
            </View>
          </Card>

          {/* Employee biometric readiness */}
          <Card style={styles.cardSpacing}>
            <View style={styles.cardHeaderRow}>
              <Text style={Typography.sectionLabel}>Direktori & Biometrik</Text>
              <TouchableOpacity
                onPress={() => router.push('/admin/(tabs)/employees')}
                activeOpacity={0.7}
              >
                <Text style={styles.inlineLink}>Kelola</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.empRow}>
              <View style={styles.empStat}>
                <Text style={[styles.empValue, Typography.tabular]}>{totalActive}</Text>
                <Text style={styles.empLabel}>Karyawan Aktif</Text>
              </View>
              <View style={styles.empStat}>
                <Text
                  style={[
                    styles.empValue,
                    Typography.tabular,
                    { color: SemanticPalette.success },
                  ]}
                >
                  {registeredFaceCount}
                </Text>
                <Text style={styles.empLabel}>Wajah Terdaftar</Text>
              </View>
              <View style={styles.empStat}>
                <Text
                  style={[
                    styles.empValue,
                    Typography.tabular,
                    {
                      color:
                        missingFaceCount > 0
                          ? SemanticPalette.warning
                          : AdminPalette.textSecondary,
                    },
                  ]}
                >
                  {missingFaceCount}
                </Text>
                <Text style={styles.empLabel}>Perlu Registrasi</Text>
              </View>
            </View>
          </Card>

          {/* Today attendance activity */}
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeaderRow}>
              <Text style={Typography.sectionLabel}>Aktivitas Hari Ini</Text>
              <TouchableOpacity
                onPress={() => router.push('/admin/(tabs)/reports')}
                activeOpacity={0.7}
              >
                <Text style={styles.inlineLink}>Lihat Rekap</Text>
              </TouchableOpacity>
            </View>

            {recentActivity.length === 0 ? (
              <Card>
                <View style={styles.emptyActivity}>
                  <EmptyState
                    icon="clock"
                    title="Belum ada aktivitas absensi hari ini"
                    description="Catatan masuk dan pulang karyawan hari ini akan muncul di sini."
                  />
                </View>
              </Card>
            ) : (
              <Card style={styles.activityCard}>
                {recentActivity.map((item, idx) => {
                  const hasOut = item.check_out_at !== null;
                  return (
                    <View
                      key={item.employee_id}
                      style={[
                        styles.activityRow,
                        idx > 0 && styles.activityRowBorder,
                      ]}
                    >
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
                            hasOut && { color: AdminPalette.accent },
                          ]}
                        >
                          {hasOut
                            ? `Pulang ${formatWIBClock(item.check_out_at)}`
                            : 'Bertugas'}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </Card>
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

function ModelIndicator({ label, ready }: { label: string; ready: boolean }) {
  return (
    <View style={styles.modelChip}>
      <View
        style={[
          styles.modelDot,
          { backgroundColor: ready ? SemanticPalette.success : SemanticPalette.danger },
        ]}
      />
      <Text style={styles.modelLabel}>{label}</Text>
    </View>
  );
}

function MetricTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: string;
}) {
  return (
    <View style={styles.metricTile}>
      <Text style={[styles.metricValue, Typography.tabular, { color: tone }]}>
        {value}
      </Text>
      <Text style={styles.metricLabel} numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: AdminPalette.background,
  },
  kioskChip: {
    minHeight: 38,
    paddingHorizontal: Space.md,
    borderRadius: Radius.pill,
    backgroundColor: AdminPalette.primaryMuted,
    borderWidth: 1,
    borderColor: AdminPalette.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  kioskChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: AdminPalette.primary,
  },
  content: {
    padding: Space.lg,
    paddingBottom: Space.xxl,
  },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    backgroundColor: SemanticPalette.warningTint,
    borderWidth: 1,
    borderColor: SemanticPalette.warningBorder,
    borderRadius: Radius.md,
    padding: Space.md,
    marginBottom: Space.md,
  },
  alertCopy: {
    flex: 1,
  },
  alertTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: SemanticPalette.warning,
  },
  alertSub: {
    fontSize: 12,
    color: AdminPalette.textSecondary,
    marginTop: 2,
  },
  cardSpacing: {
    marginBottom: Space.md,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Space.md,
  },
  modelRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Space.sm,
  },
  modelChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: AdminPalette.surfaceMuted,
    borderRadius: Radius.sm,
    paddingHorizontal: Space.md,
    paddingVertical: 6,
  },
  modelDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  modelLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: AdminPalette.text,
  },
  ratioText: {
    fontSize: 15,
    fontWeight: '700',
    color: AdminPalette.primary,
  },
  progressTrack: {
    height: 6,
    backgroundColor: AdminPalette.surfaceMuted,
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: Space.md,
  },
  progressFill: {
    height: '100%',
    backgroundColor: AdminPalette.accent,
    borderRadius: 3,
  },
  metricsSplit: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  metricTile: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Space.xs,
  },
  metricDivider: {
    width: 1,
    backgroundColor: AdminPalette.border,
  },
  metricValue: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 2,
  },
  metricLabel: {
    fontSize: 11,
    color: AdminPalette.textSecondary,
    textAlign: 'center',
  },
  inlineLink: {
    fontSize: 13,
    fontWeight: '600',
    color: AdminPalette.accent,
  },
  empRow: {
    flexDirection: 'row',
    gap: Space.md,
  },
  empStat: {
    flex: 1,
    backgroundColor: AdminPalette.surfaceMuted,
    borderRadius: Radius.sm,
    padding: Space.md,
    alignItems: 'center',
  },
  empValue: {
    fontSize: 20,
    fontWeight: '700',
    color: AdminPalette.text,
    marginBottom: 2,
  },
  empLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: AdminPalette.textSecondary,
    textAlign: 'center',
  },
  sectionBlock: {
    marginTop: Space.xs,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Space.sm,
  },
  emptyActivity: {
    minHeight: 160,
  },
  activityCard: {
    padding: 0,
    overflow: 'hidden',
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
    gap: Space.md,
  },
  activityRowBorder: {
    borderTopWidth: 1,
    borderTopColor: AdminPalette.border,
  },
  activityAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: AdminPalette.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityAvatarText: {
    fontSize: 15,
    fontWeight: '700',
    color: AdminPalette.primary,
  },
  activityInfo: {
    flex: 1,
  },
  activityName: {
    fontSize: 14,
    fontWeight: '600',
    color: AdminPalette.text,
  },
  activityMeta: {
    fontSize: 12,
    color: AdminPalette.textSecondary,
  },
  activityTimes: {
    alignItems: 'flex-end',
  },
  timeLine: {
    fontSize: 13,
    fontWeight: '600',
    color: AdminPalette.text,
  },
  timeSub: {
    fontSize: 12,
    color: AdminPalette.textSecondary,
  },
});
