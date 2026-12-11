import {
  View,
  Text,
  TouchableOpacity,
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
import { KioskPalette, Radius, Space } from '@/constants/theme';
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

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: Math.max(insets.top, 16) + Space.sm,
          paddingBottom: Math.max(insets.bottom, 16) + Space.md,
        },
      ]}
    >
      <StatusBar barStyle="light-content" />

      {/* Top utility bar */}
      <View style={styles.topBar}>
        <View style={styles.brandGroup}>
          <View style={styles.brandMark}>
            <Icon name="scan" size={16} color={KioskPalette.accent} />
          </View>
          <View>
            <Text style={styles.companyName}>PT Hadi Scada Inovasindo</Text>
            <Text style={styles.companySub}>Kiosk Absensi Biometrik</Text>
          </View>
        </View>

        <Link href="/admin/login" asChild>
          <TouchableOpacity
            style={styles.adminLink}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Buka Panel Admin"
          >
            <Icon name="shield" size={15} color={KioskPalette.textSecondary} />
            <Text style={styles.adminLinkText}>Admin</Text>
          </TouchableOpacity>
        </Link>
      </View>

      {/* Dry-run banner when biometric test mode is enabled */}
      {testMode ? (
        <View style={styles.testBanner}>
          <Icon name="alert" size={16} color="#F3C66F" />
          <View style={styles.testBannerCopy}>
            <Text style={styles.testBannerTitle}>MODE PENGUJIAN AKTIF (DRY-RUN)</Text>
            <Text style={styles.testBannerSub}>
              {testConfig.scenario ?? 'Skenario'} · {testConfig.variant ?? '-'} ·{' '}
              {testConfig.lighting ?? '-'}
              {testConfig.distance_cm ? ` · ${testConfig.distance_cm} cm` : ''}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Central clock + live server status */}
      <View style={styles.centerBlock}>
        <View style={styles.wibPill}>
          <Text style={styles.wibPillText}>WAKTU INDONESIA BARAT</Text>
        </View>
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
              {serverOk ? 'Server siap menerima verifikasi' : 'Server tidak terhubung'}
            </Text>
          </View>

          {serverOk && todayRows ? (
            <View style={styles.summaryStrip}>
              <Text style={styles.summaryText}>
                Kehadiran hari ini:{' '}
                <Text style={styles.summaryStrong}>
                  {checkedInCount}/{totalEmployees} masuk
                </Text>
                {'  ·  '}
                <Text style={styles.summaryStrong}>{checkedOutCount} pulang</Text>
              </Text>
            </View>
          ) : null}

          {!serverOk ? (
            <View style={styles.offlineInfo}>
              <Text style={styles.offlineHint}>
                Pastikan backend menyala dan terhubung ke jaringan atau tunnel ADB yang sama.
              </Text>
              <Text style={styles.offlineTarget} numberOfLines={2}>
                Target: {baseUrl}
                {healthError ? ` (${getErrorMessage(healthError)})` : ''}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Bottom mode switch & primary action */}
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

        <TouchableOpacity
          style={[styles.scanButton, !serverOk && styles.scanButtonDisabled]}
          onPress={() => router.push('/scan')}
          activeOpacity={0.85}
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
        </TouchableOpacity>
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
    borderWidth: 1,
    borderColor: KioskPalette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  companyName: {
    fontSize: 15,
    fontWeight: '600',
    color: KioskPalette.text,
  },
  companySub: {
    fontSize: 12,
    color: KioskPalette.textSecondary,
  },
  adminLink: {
    minHeight: 44,
    paddingHorizontal: Space.md,
    borderRadius: Radius.pill,
    backgroundColor: KioskPalette.surface,
    borderWidth: 1,
    borderColor: KioskPalette.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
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
    borderWidth: 1,
    borderColor: KioskPalette.warning,
    borderRadius: Radius.md,
    paddingHorizontal: Space.md,
    paddingVertical: Space.sm,
    marginTop: Space.md,
  },
  testBannerCopy: {
    flex: 1,
  },
  testBannerTitle: {
    color: '#F3C66F',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  testBannerSub: {
    color: KioskPalette.textSecondary,
    fontSize: 12,
    marginTop: 1,
  },
  centerBlock: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Space.lg,
  },
  wibPill: {
    paddingHorizontal: Space.md,
    paddingVertical: 4,
    borderRadius: Radius.pill,
    backgroundColor: KioskPalette.surface,
    borderWidth: 1,
    borderColor: KioskPalette.border,
    marginBottom: Space.sm,
  },
  wibPillText: {
    color: KioskPalette.accent,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.9,
  },
  time: {
    fontSize: 56,
    fontWeight: '700',
    color: KioskPalette.text,
    letterSpacing: 1,
    fontVariant: ['tabular-nums'],
  },
  date: {
    fontSize: 15,
    fontWeight: '500',
    color: KioskPalette.textSecondary,
    marginTop: 2,
    marginBottom: Space.xl,
  },
  statusCard: {
    width: '100%',
    backgroundColor: KioskPalette.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: KioskPalette.border,
    padding: Space.md,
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
    backgroundColor: KioskPalette.accent,
  },
  dotDisconnected: {
    backgroundColor: KioskPalette.danger,
  },
  statusLabel: {
    color: KioskPalette.text,
    fontSize: 13,
    fontWeight: '600',
  },
  summaryStrip: {
    borderTopWidth: 1,
    borderTopColor: KioskPalette.border,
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
    borderTopWidth: 1,
    borderTopColor: KioskPalette.border,
    paddingTop: Space.sm,
    gap: 4,
  },
  offlineHint: {
    color: '#EAA3A3',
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
    borderWidth: 1,
    borderColor: KioskPalette.border,
    padding: 4,
    gap: 4,
  },
  toggleOption: {
    flex: 1,
    minHeight: 48,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleOptionActive: {
    backgroundColor: KioskPalette.surfaceElevated,
    borderWidth: 1,
    borderColor: KioskPalette.accent,
  },
  toggleLabel: {
    color: KioskPalette.textSecondary,
    fontSize: 15,
    fontWeight: '600',
  },
  toggleLabelActive: {
    color: KioskPalette.accent,
    fontWeight: '700',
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
  scanButtonDisabled: {
    backgroundColor: KioskPalette.surfaceElevated,
    borderWidth: 1,
    borderColor: KioskPalette.border,
  },
  scanButtonText: {
    color: KioskPalette.accentInk,
    fontSize: 16,
    fontWeight: '700',
  },
  scanButtonTextDisabled: {
    color: KioskPalette.textSecondary,
  },
});
