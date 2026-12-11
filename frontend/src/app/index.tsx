import {
  View,
  Text,
  TouchableOpacity,
  Pressable,
  Animated,
  StyleSheet,
  StatusBar,
} from 'react-native';
import { router, Link, useFocusEffect } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getTodayAttendance } from '@/api/attendance';
import { getHealth } from '@/api/health';
import { Icon } from '@/components/Icon';
import { SurfaceMaterial } from '@/components/SurfaceMaterial';
import { Hairline, KioskPalette, Radius, Space } from '@/constants/theme';
import { getErrorMessage } from '@/lib/errors';
import { useAttendanceTypeStore } from '@/store/attendanceType';
import { useSettingsStore } from '@/store/settings';
import { useTestModeStore } from '@/store/testMode';

function getWIBTime(): { time: string; date: string } {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const hours = String(wib.getUTCHours()).padStart(2, '0');
  const minutes = String(wib.getUTCMinutes()).padStart(2, '0');
  const seconds = String(wib.getUTCSeconds()).padStart(2, '0');

  const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  const dayName = days[wib.getUTCDay()];
  const dateNum = wib.getUTCDate();
  const monthName = months[wib.getUTCMonth()];
  const year = wib.getUTCFullYear();

  return {
    time: `${hours}:${minutes}:${seconds}`,
    date: `${dayName}, ${dateNum} ${monthName} ${year}`,
  };
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const [clock, setClock] = useState(getWIBTime);
  const attendanceType = useAttendanceTypeStore((s) => s.type);
  const toggleType = useAttendanceTypeStore((s) => s.toggle);
  const testMode = useTestModeStore((s) => s.isActive);
  const testConfig = useTestModeStore((s) => s.config);
  const baseUrl = useSettingsStore((s) => s.baseUrl);
  const [scanScale] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const timer = setInterval(() => setClock(getWIBTime()), 1000);
    return () => clearInterval(timer);
  }, []);

  const {
    data: health,
    isError: serverDown,
    error: healthError,
  } = useQuery({
    queryKey: ['health', baseUrl],
    queryFn: getHealth,
    refetchInterval: 30_000,
    retry: 1,
  });

  const serverOk = !!health && !serverDown;

  const { data: todayRows, refetch: refetchToday } = useQuery({
    queryKey: ['today-attendance'],
    queryFn: getTodayAttendance,
    enabled: serverOk,
    refetchInterval: 30_000,
    retry: 1,
  });

  useFocusEffect(
    useCallback(() => {
      if (serverOk) {
        refetchToday();
      }
    }, [serverOk, refetchToday]),
  );

  const totalEmployees = todayRows?.length ?? 0;
  const checkedInCount = todayRows?.filter((r) => r.check_in_at !== null).length ?? 0;
  const checkedOutCount = todayRows?.filter((r) => r.check_out_at !== null).length ?? 0;

  const animateScanBtn = (toValue: number) => {
    Animated.timing(scanScale, {
      toValue,
      duration: 110,
      useNativeDriver: true,
    }).start();
  };

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: Math.max(insets.top, 14) + Space.sm,
          paddingBottom: Math.max(insets.bottom, 16) + Space.md,
        },
      ]}
    >
      <StatusBar barStyle="light-content" />

      {/* Top Navigation Utility */}
      <View style={styles.topBar}>
        <View style={styles.brandGroup}>
          <View style={styles.brandMark}>
            <Icon name="scan" size={16} color={KioskPalette.accent} />
          </View>
          <View>
            <Text style={styles.companyName}>PT Hadi Scada Inovasindo</Text>
            <Text style={styles.companySub}>Absensi Biometrik</Text>
          </View>
        </View>

        <Link href="/admin/login" asChild>
          <TouchableOpacity
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Buka Panel Admin"
          >
            <SurfaceMaterial scheme="dark" style={styles.adminLink}>
              <Icon name="shield" size={14} color={KioskPalette.textSecondary} />
              <Text style={styles.adminLinkText}>Admin</Text>
            </SurfaceMaterial>
          </TouchableOpacity>
        </Link>
      </View>

      {/* Dry-run indicator banner */}
      {testMode ? (
        <View style={styles.testBanner}>
          <Icon name="alert" size={15} color={KioskPalette.warning} />
          <View style={styles.testBannerCopy}>
            <Text style={styles.testBannerTitle}>Mode Pengujian Aktif (Dry-Run)</Text>
            <Text style={styles.testBannerSub}>
              {testConfig.scenario ?? 'Skenario'} · {testConfig.variant ?? '-'} ·{' '}
              {testConfig.lighting ?? '-'}
              {testConfig.distance_cm ? ` · ${testConfig.distance_cm} cm` : ''}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Center Display Clock & Operational Strip */}
      <View style={styles.centerBlock}>
        <Text style={styles.wibLabel}>WIB (UTC+7)</Text>
        <Text style={styles.time} adjustsFontSizeToFit numberOfLines={1}>
          {clock.time}
        </Text>
        <Text style={styles.date}>{clock.date}</Text>

        <View style={styles.statusCard}>
          <View style={styles.statusRow}>
            <View
              style={[
                styles.statusDot,
                serverOk ? styles.dotConnected : styles.dotDisconnected,
              ]}
            />
            <Text style={styles.statusLabel}>
              {serverOk ? 'Server Terhubung' : 'Server Tidak Terhubung'}
            </Text>
          </View>

          {serverOk && todayRows ? (
            <View style={styles.summaryStrip}>
              <Text style={styles.summaryText}>
                Hari ini: <Text style={styles.summaryStrong}>{checkedInCount}/{totalEmployees}</Text> masuk ·{' '}
                <Text style={styles.summaryStrong}>{checkedOutCount}</Text> pulang
              </Text>
            </View>
          ) : null}

          {!serverOk ? (
            <View style={styles.offlineInfo}>
              <Text style={styles.offlineHint}>
                Pastikan backend aktif dan terhubung di jaringan atau tunnel ADB yang sama.
              </Text>
              <Text style={styles.offlineTarget} numberOfLines={2}>
                {baseUrl}
                {healthError ? ` · ${getErrorMessage(healthError)}` : ''}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Bottom Controls */}
      <View style={styles.actionArea}>
        <View style={styles.toggleTrack}>
          <TouchableOpacity
            style={[
              styles.toggleOption,
              attendanceType === 'check_in' && styles.toggleOptionActive,
            ]}
            onPress={() => attendanceType !== 'check_in' && toggleType()}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.toggleLabel,
                attendanceType === 'check_in' && styles.toggleLabelActive,
              ]}
            >
              Masuk
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.toggleOption,
              attendanceType === 'check_out' && styles.toggleOptionActive,
            ]}
            onPress={() => attendanceType !== 'check_out' && toggleType()}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.toggleLabel,
                attendanceType === 'check_out' && styles.toggleLabelActive,
              ]}
            >
              Pulang
            </Text>
          </TouchableOpacity>
        </View>

        <Animated.View style={{ transform: [{ scale: scanScale }] }}>
          <Pressable
            style={({ pressed }) => [
              styles.scanButton,
              !serverOk && styles.scanButtonDisabled,
              serverOk && pressed && styles.scanButtonPressed,
            ]}
            onPress={() => router.push('/scan')}
            onPressIn={() => serverOk && animateScanBtn(0.98)}
            onPressOut={() => animateScanBtn(1)}
            disabled={!serverOk}
            accessibilityRole="button"
          >
            <Icon
              name={serverOk ? 'scan' : 'alert'}
              size={20}
              color={serverOk ? KioskPalette.accentInk : KioskPalette.textSecondary}
            />
            <Text
              style={[
                styles.scanButtonText,
                !serverOk && styles.scanButtonTextDisabled,
              ]}
            >
              {serverOk ? 'Mulai Pindai Wajah' : 'Server Tidak Tersedia'}
            </Text>
          </Pressable>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: KioskPalette.background,
    paddingHorizontal: Space.lg,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.md,
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    flex: 1,
  },
  brandMark: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm,
    backgroundColor: KioskPalette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  companyName: {
    fontSize: 15,
    fontWeight: '600',
    color: KioskPalette.text,
    letterSpacing: -0.2,
  },
  companySub: {
    fontSize: 12,
    color: KioskPalette.textSecondary,
  },
  adminLink: {
    minHeight: 40,
    paddingHorizontal: Space.md + 2,
    borderRadius: Radius.pill,
    borderWidth: Hairline,
    borderColor: KioskPalette.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    overflow: 'hidden',
  },
  adminLinkText: {
    color: KioskPalette.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  testBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    backgroundColor: KioskPalette.warningTint,
    borderRadius: Radius.md,
    paddingHorizontal: Space.md,
    paddingVertical: Space.sm + 2,
    marginTop: Space.md,
  },
  testBannerCopy: {
    flex: 1,
  },
  testBannerTitle: {
    color: KioskPalette.warning,
    fontSize: 12,
    fontWeight: '600',
  },
  testBannerSub: {
    color: KioskPalette.textSecondary,
    fontSize: 12,
    marginTop: 1,
  },
  centerBlock: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Space.md,
  },
  wibLabel: {
    color: KioskPalette.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.4,
    marginBottom: 4,
  },
  time: {
    fontSize: 60,
    fontWeight: '600',
    color: KioskPalette.text,
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
  },
  date: {
    fontSize: 16,
    fontWeight: '400',
    color: KioskPalette.textSecondary,
    marginTop: 2,
    marginBottom: Space.xl,
  },
  statusCard: {
    width: '100%',
    backgroundColor: KioskPalette.surface,
    borderRadius: Radius.lg,
    padding: Space.md + 2,
    gap: Space.sm,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.sm,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dotConnected: {
    backgroundColor: KioskPalette.success,
  },
  dotDisconnected: {
    backgroundColor: KioskPalette.danger,
  },
  statusLabel: {
    color: KioskPalette.text,
    fontSize: 14,
    fontWeight: '500',
  },
  summaryStrip: {
    borderTopWidth: Hairline,
    borderTopColor: KioskPalette.borderStrong,
    paddingTop: Space.sm,
    alignItems: 'center',
  },
  summaryText: {
    color: KioskPalette.textSecondary,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  summaryStrong: {
    color: KioskPalette.text,
    fontWeight: '600',
  },
  offlineInfo: {
    borderTopWidth: Hairline,
    borderTopColor: KioskPalette.borderStrong,
    paddingTop: Space.sm,
    gap: 4,
  },
  offlineHint: {
    color: KioskPalette.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  offlineTarget: {
    color: KioskPalette.textMuted,
    fontSize: 11,
    textAlign: 'center',
  },
  actionArea: {
    gap: Space.md,
  },
  toggleTrack: {
    flexDirection: 'row',
    backgroundColor: KioskPalette.surface,
    borderRadius: Radius.md,
    padding: 3,
    gap: 3,
  },
  toggleOption: {
    flex: 1,
    minHeight: 46,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleOptionActive: {
    backgroundColor: KioskPalette.surfaceElevated,
  },
  toggleLabel: {
    color: KioskPalette.textSecondary,
    fontSize: 15,
    fontWeight: '500',
  },
  toggleLabelActive: {
    color: KioskPalette.text,
    fontWeight: '600',
  },
  scanButton: {
    minHeight: 56,
    borderRadius: Radius.md,
    backgroundColor: KioskPalette.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.sm,
    paddingHorizontal: Space.lg,
  },
  scanButtonPressed: {
    opacity: 0.88,
  },
  scanButtonDisabled: {
    backgroundColor: KioskPalette.surface,
  },
  scanButtonText: {
    color: KioskPalette.accentInk,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  scanButtonTextDisabled: {
    color: KioskPalette.textSecondary,
  },
});
