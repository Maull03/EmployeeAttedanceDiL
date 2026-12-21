/**
 * Layar Utama Absensi (Kiosk) — index.tsx
 *
 * Fitur:
 * - Jam & tanggal real-time zona WIB
 * - Toggle Masuk | Pulang
 * - Tombol besar "Mulai Pindai" → navigasi ke /scan
 * - Ikon status server (GET /health) — hijau/merah
 * - Tautan kecil "Admin" di pojok kanan atas
 */
import { Ionicons } from '@expo/vector-icons';
import {
  Image,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ScrollView,
} from 'react-native';
import { router, Link, useFocusEffect } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';

import { getTodayAttendance } from '@/api/attendance';
import { getHealth } from '@/api/health';
import { Palette, Radii, Shadows } from '@/constants/theme';
import { getErrorMessage } from '@/lib/errors';
import { useAttendanceTypeStore } from '@/store/attendanceType';
import { useSettingsStore } from '@/store/settings';
import { useTestModeStore } from '@/store/testMode';

function getWIBTime(): { time: string; date: string } {
  // WIB = UTC+7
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
  const [clock, setClock] = useState(getWIBTime);
  const attendanceType = useAttendanceTypeStore((s) => s.type);
  const toggleType = useAttendanceTypeStore((s) => s.toggle);
  const testMode = useTestModeStore((s) => s.isActive);
  const testConfig = useTestModeStore((s) => s.config);
  const baseUrl = useSettingsStore((s) => s.baseUrl);

  // Update jam setiap detik
  useEffect(() => {
    const timer = setInterval(() => setClock(getWIBTime()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Status server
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

  // Ringkasan absensi hari ini dari GET /attendance/today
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
  const notCheckedInCount = Math.max(0, totalEmployees - checkedInCount);

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" />

      {/* Aksen latar lembut */}
      <View style={styles.bgDecorTop} pointerEvents="none" />
      <View style={styles.bgDecorBottom} pointerEvents="none" />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.innerWrap}>
          {/* ── Banner MODE PENGUJIAN (§5.5) ───────────────────── */}
          {testMode && (
            <View style={styles.testBanner}>
              <View style={styles.testBannerHeader}>
                <Ionicons name="flask" size={15} color={Palette.warning} />
                <Text style={styles.testBannerTitle}>MODE PENGUJIAN AKTIF</Text>
              </View>
              <Text style={styles.testBannerSub}>
                {testConfig.scenario ?? 'Skenario'} · {testConfig.variant ?? '-'} · {testConfig.lighting ?? '-'}
                {testConfig.distance_cm ? ` · ${testConfig.distance_cm}cm` : ''}
              </Text>
            </View>
          )}

          {/* ── Header Brand & Tombol Admin ────────────────────── */}
          <View style={styles.topBar}>
            <View style={styles.brandGroup}>
              <View style={styles.brandIconBox}>
                <Image
                  source={require('../../assets/images/pt-hadi-scada-logo.png')}
                  style={styles.brandLogo}
                  resizeMode="contain"
                  accessibilityLabel="Logo PT Hadi Scada Inovasindo"
                />
              </View>
              <View style={styles.brandTextWrap}>
                <Text style={styles.companyName} numberOfLines={1}>
                  PT Hadi Scada Inovasindo
                </Text>
                <Text style={styles.companySub}>Sistem Absensi Wajah</Text>
              </View>
            </View>

            <Link href="/admin/login" asChild>
              <TouchableOpacity style={styles.adminLink} activeOpacity={0.75}>
                <Ionicons name="settings-outline" size={15} color={Palette.textSecondary} />
                <Text style={styles.adminLinkText}>Admin</Text>
              </TouchableOpacity>
            </Link>
          </View>

          {/* ── Hero Attendance Card ───────────────────────────── */}
          <View style={styles.heroCard}>
            {/* Status Server HUD Pill */}
            <View
              style={[
                styles.serverStatusPill,
                serverOk ? styles.pillOk : styles.pillDown,
              ]}
            >
              <Ionicons
                name={serverOk ? 'checkmark-circle' : 'cloud-offline-outline'}
                size={15}
                color={serverOk ? Palette.success : Palette.danger}
              />
              <Text
                style={[
                  styles.serverText,
                  serverOk ? styles.serverTextOk : styles.serverTextDown,
                ]}
              >
                {serverOk ? 'Server terhubung' : 'Server tidak terhubung'}
              </Text>
            </View>

            {/* Jam & Tanggal WIB */}
            <Text style={styles.time}>{clock.time}</Text>
            <Text style={styles.date}>{clock.date}</Text>

            {/* Ringkasan Kehadiran Hari Ini (KPI Tiles) */}
            {serverOk && todayRows && (
              <View style={styles.kpiRow}>
                <View style={styles.kpiTile}>
                  <View style={[styles.kpiIconWrap, { backgroundColor: Palette.successSoft }]}>
                    <Ionicons name="enter-outline" size={15} color={Palette.success} />
                  </View>
                  <Text style={styles.kpiValue}>{checkedInCount}</Text>
                  <Text style={styles.kpiLabel}>Hadir</Text>
                </View>

                <View style={styles.kpiTile}>
                  <View style={[styles.kpiIconWrap, { backgroundColor: Palette.primarySoft }]}>
                    <Ionicons name="exit-outline" size={15} color={Palette.primary} />
                  </View>
                  <Text style={styles.kpiValue}>{checkedOutCount}</Text>
                  <Text style={styles.kpiLabel}>Pulang</Text>
                </View>

                <View style={styles.kpiTile}>
                  <View style={[styles.kpiIconWrap, { backgroundColor: Palette.surfaceSubtle }]}>
                    <Ionicons name="time-outline" size={15} color={Palette.textMuted} />
                  </View>
                  <Text style={styles.kpiValue}>{notCheckedInCount}</Text>
                  <Text style={styles.kpiLabel}>Belum Absen</Text>
                </View>
              </View>
            )}

            {/* ── Toggle Masuk | Pulang ──────────────────────── */}
            <View style={styles.toggleContainer}>
              <TouchableOpacity
                style={[
                  styles.toggleButton,
                  attendanceType === 'check_in' && styles.toggleActive,
                ]}
                onPress={() => attendanceType !== 'check_in' && toggleType()}
                activeOpacity={0.85}
              >
                <Ionicons
                  name="log-in-outline"
                  size={17}
                  color={attendanceType === 'check_in' ? '#FFFFFF' : Palette.textMuted}
                />
                <Text
                  style={[
                    styles.toggleText,
                    attendanceType === 'check_in' && styles.toggleTextActive,
                  ]}
                >
                  Masuk
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.toggleButton,
                  attendanceType === 'check_out' && styles.toggleActive,
                ]}
                onPress={() => attendanceType !== 'check_out' && toggleType()}
                activeOpacity={0.85}
              >
                <Ionicons
                  name="log-out-outline"
                  size={17}
                  color={attendanceType === 'check_out' ? '#FFFFFF' : Palette.textMuted}
                />
                <Text
                  style={[
                    styles.toggleText,
                    attendanceType === 'check_out' && styles.toggleTextActive,
                  ]}
                >
                  Pulang
                </Text>
              </TouchableOpacity>
            </View>

            {/* ── Tombol Mulai Pindai ────────────────────────── */}
            <TouchableOpacity
              style={[styles.scanButton, !serverOk && styles.scanButtonDisabled]}
              onPress={() => router.push('/scan')}
              activeOpacity={0.85}
              disabled={!serverOk}
            >
              <View style={styles.scanButtonRow}>
                <Ionicons
                  name={serverOk ? 'scan-outline' : 'warning-outline'}
                  size={21}
                  color="#FFFFFF"
                />
                <Text style={styles.scanButtonText}>
                  {serverOk ? 'Mulai Pindai' : 'Server Tidak Tersedia'}
                </Text>
              </View>
              {serverOk && (
                <Text style={styles.scanButtonSub}>
                  Verifikasi biometrik wajah · {attendanceType === 'check_in' ? 'Absen Masuk' : 'Absen Pulang'}
                </Text>
              )}
            </TouchableOpacity>

            {!serverOk && (
              <View style={styles.offlineBox}>
                <Text style={styles.serverWarning}>
                  Pastikan server menyala dan terhubung ke jaringan yang sama.
                </Text>
                <Text style={styles.serverDebug}>
                  Target: {baseUrl}
                  {healthError ? ` (${getErrorMessage(healthError)})` : ''}
                </Text>
              </View>
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Palette.canvas,
  },
  bgDecorTop: {
    position: 'absolute',
    top: -130,
    right: -90,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: 'rgba(10, 102, 255, 0.06)',
  },
  bgDecorBottom: {
    position: 'absolute',
    bottom: -150,
    left: -100,
    width: 340,
    height: 340,
    borderRadius: 170,
    backgroundColor: 'rgba(88, 86, 214, 0.05)',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingTop: 52,
    paddingBottom: 32,
  },
  innerWrap: {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    gap: 18,
  },
  // ── Test mode banner ──
  testBanner: {
    backgroundColor: Palette.warningSoft,
    borderWidth: 1,
    borderColor: Palette.warningBorder,
    borderRadius: Radii.lg,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  testBannerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  testBannerTitle: {
    color: Palette.warning,
    fontWeight: '800',
    fontSize: 12,
    letterSpacing: 0.6,
  },
  testBannerSub: {
    color: '#92400E',
    fontSize: 12,
    marginTop: 2,
    textAlign: 'center',
  },
  // ── Top Bar ──
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  brandIconBox: {
    width: 42,
    height: 42,
    borderRadius: Radii.md,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: 5,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.card,
  },
  brandLogo: {
    width: '100%',
    height: '100%',
  },
  brandTextWrap: {
    flex: 1,
  },
  companyName: {
    fontSize: 16,
    fontWeight: '700',
    color: Palette.textPrimary,
    letterSpacing: -0.2,
  },
  companySub: {
    fontSize: 12,
    fontWeight: '500',
    color: Palette.textMuted,
    marginTop: 1,
  },
  adminLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: Radii.pill,
    backgroundColor: Palette.glassLight,
    borderWidth: 1,
    borderColor: Palette.border,
    ...Shadows.card,
  },
  adminLinkText: {
    color: Palette.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  // ── Hero Card ──
  heroCard: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.xxl,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Palette.border,
    ...Shadows.elevated,
  },
  serverStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
    marginBottom: 18,
  },
  pillOk: {
    backgroundColor: Palette.successSoft,
    borderColor: Palette.successBorder,
  },
  pillDown: {
    backgroundColor: Palette.dangerSoft,
    borderColor: Palette.dangerBorder,
  },
  serverText: {
    fontSize: 12,
    fontWeight: '700',
  },
  serverTextOk: { color: Palette.success },
  serverTextDown: { color: Palette.danger },
  time: {
    fontSize: 54,
    fontWeight: '800',
    color: Palette.textPrimary,
    letterSpacing: -1.5,
    fontVariant: ['tabular-nums'],
  },
  date: {
    fontSize: 14,
    fontWeight: '600',
    color: Palette.textMuted,
    marginTop: 4,
    marginBottom: 20,
  },
  // ── Today KPI Grid ──
  kpiRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
    marginBottom: 20,
  },
  kpiTile: {
    flex: 1,
    backgroundColor: Palette.surfaceMuted,
    borderRadius: Radii.md,
    paddingVertical: 11,
    paddingHorizontal: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Palette.border,
    gap: 4,
  },
  kpiIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiValue: {
    fontSize: 18,
    fontWeight: '800',
    color: Palette.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: Palette.textMuted,
  },
  // ── Toggle ──
  toggleContainer: {
    flexDirection: 'row',
    backgroundColor: Palette.surfaceSubtle,
    borderRadius: Radii.pill,
    padding: 4,
    marginBottom: 18,
    width: '100%',
    gap: 4,
  },
  toggleButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: Radii.pill,
  },
  toggleActive: {
    backgroundColor: Palette.primary,
    ...Shadows.card,
  },
  toggleText: {
    color: Palette.textMuted,
    fontSize: 14,
    fontWeight: '700',
  },
  toggleTextActive: {
    color: Palette.textInverse,
  },
  // ── Scan button ──
  scanButton: {
    width: '100%',
    backgroundColor: Palette.primary,
    borderRadius: Radii.lg,
    paddingVertical: 17,
    paddingHorizontal: 24,
    alignItems: 'center',
    ...Shadows.primaryButton,
  },
  scanButtonDisabled: {
    backgroundColor: Palette.textSubtle,
    shadowOpacity: 0,
    elevation: 0,
  },
  scanButtonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scanButtonText: {
    color: Palette.textInverse,
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  scanButtonSub: {
    color: 'rgba(255,255,255,0.84)',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 3,
  },
  offlineBox: {
    marginTop: 14,
    backgroundColor: Palette.dangerSoft,
    borderWidth: 1,
    borderColor: Palette.dangerBorder,
    borderRadius: Radii.md,
    padding: 12,
    width: '100%',
    alignItems: 'center',
  },
  serverWarning: {
    color: Palette.danger,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  serverDebug: {
    marginTop: 4,
    color: '#991B1B',
    fontSize: 11,
    textAlign: 'center',
  },
});
