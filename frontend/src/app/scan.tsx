/**
 * Layar Pemindaian (scan.tsx)
 *
 * Aturan teknis:
 * - videoQuality: '480p', mute: true (di useScanMachine)
 * - Teks instruksi challenge: fontSize 32+, fontWeight '900', warna putih
 *   dengan shadow gelap — terbaca jelas dari 100 cm
 * - File video dihapus setelah upload (di useScanMachine via expo-file-system)
 */
import { Ionicons } from '@expo/vector-icons';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  StatusBar,
} from 'react-native';
import { useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useRef } from 'react';
import type { CameraView as CameraViewType } from 'expo-camera';

import { Palette, Radii, Shadows } from '@/constants/theme';
import { useScanMachine } from '@/features/attendance/useScanMachine';
import { CameraFrame } from '@/features/attendance/CameraFrame';
import { Countdown } from '@/features/attendance/Countdown';
import { ResultView } from '@/features/attendance/ResultView';
import { useAttendanceTypeStore } from '@/store/attendanceType';

export default function ScanScreen() {
  const cameraRef = useRef<CameraViewType | null>(null);
  const [permission, requestPermission] = useCameraPermissions();

  const attendanceType = useAttendanceTypeStore((s) => s.type);
  const machine = useScanMachine(attendanceType);
  const modeLabel = attendanceType === 'check_in' ? 'Absen Masuk' : 'Absen Pulang';

  // ── Izin kamera ─────────────────────────────────────────────
  if (!permission) {
    return (
      <View style={styles.center}>
        <StatusBar barStyle="dark-content" />
        <ActivityIndicator size="large" color={Palette.primary} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <StatusBar barStyle="dark-content" />
        <View style={styles.permCard}>
          <View style={styles.permIconBadge}>
            <Ionicons name="camera-outline" size={28} color={Palette.primary} />
          </View>
          <Text style={styles.permTitle}>Izin Kamera Diperlukan</Text>
          <Text style={styles.permDesc}>
            Kamera depan digunakan untuk memindai wajah saat absensi.
          </Text>
          <TouchableOpacity style={styles.permButton} onPress={requestPermission} activeOpacity={0.85}>
            <Text style={styles.permButtonText}>Izinkan Kamera</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.backLinkLight} onPress={() => router.back()}>
            <Text style={styles.backLinkLightText}>Kembali</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ── State: result ────────────────────────────────────────────
  if (machine.state === 'result' && machine.verifyResult) {
    return (
      <ResultView
        result={machine.verifyResult}
        onRepeat={machine.backToIdle}
        onDone={machine.backToIdle}
      />
    );
  }

  // ── State: idle — belum mulai ────────────────────────────────
  if (machine.state === 'idle') {
    return (
      <View style={styles.cobaltScreen}>
        <StatusBar barStyle="light-content" />

        {/* Area atas Cobalt Biometric dengan HUD Apple Glass */}
        <View style={styles.biometricHero}>
          <View style={styles.ringOuter} pointerEvents="none" />
          <View style={styles.ringMiddle} pointerEvents="none" />
          <View style={styles.ringCore}>
            <Ionicons name="scan-outline" size={46} color="#FFFFFF" />
          </View>
          <View style={styles.heroBadge}>
            <Ionicons
              name={attendanceType === 'check_in' ? 'enter-outline' : 'exit-outline'}
              size={14}
              color="#FFFFFF"
            />
            <Text style={styles.heroBadgeText}>{modeLabel}</Text>
          </View>
        </View>

        {/* Bottom Sheet Glass-Elevated */}
        <View style={styles.bottomSheet}>
          <View style={styles.sheetHandle} />
          <Text style={styles.idleTitle}>Verifikasi Wajah</Text>
          <Text style={styles.idleHint}>Siap untuk memindai wajah</Text>

          {machine.errorMessage && (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={18} color={Palette.danger} />
              <Text style={styles.errorText}>{machine.errorMessage}</Text>
            </View>
          )}

          <TouchableOpacity
            style={styles.startButton}
            onPress={() => machine.start(cameraRef)}
            activeOpacity={0.85}
          >
            <Ionicons name="play" size={18} color="#FFFFFF" />
            <Text style={styles.startButtonText}>Mulai Pindai</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.backLink} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={16} color={Palette.textMuted} />
            <Text style={styles.backLinkText}>Kembali</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ── State: requestingChallenge ───────────────────────────────
  if (machine.state === 'requestingChallenge') {
    return (
      <View style={[styles.cobaltScreen, styles.cobaltCenter]}>
        <StatusBar barStyle="light-content" />
        <View style={styles.loaderRing}>
          <ActivityIndicator size="large" color="#FFFFFF" />
        </View>
        <Text style={styles.statusText}>Meminta tantangan…</Text>
      </View>
    );
  }

  // ── State: uploading ─────────────────────────────────────────
  if (machine.state === 'uploading') {
    return (
      <View style={[styles.cobaltScreen, styles.cobaltCenter]}>
        <StatusBar barStyle="light-content" />
        <View style={styles.loaderRing}>
          <ActivityIndicator size="large" color="#FFFFFF" />
        </View>
        <Text style={styles.statusText}>Memverifikasi…</Text>
        <Text style={styles.statusSub}>Harap tunggu, sedang diproses oleh server.</Text>
      </View>
    );
  }

  // ── State: preparing & recording — tampilkan kamera ─────────
  const isPreparing = machine.state === 'preparing';
  const isRecording = machine.state === 'recording';
  const instruction = machine.challenge?.instruction ?? '';

  return (
    <View style={styles.cobaltScreen}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        contentContainerStyle={styles.scanScrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Biometric Stage */}
        <View style={styles.cameraStage}>
          {/* Apple-style Translucent HUD Mode Pill */}
          <View style={styles.stageTopPill}>
            <View
              style={[
                styles.hudDot,
                { backgroundColor: isRecording ? '#EF4444' : '#38BDF8' },
              ]}
            />
            <Text style={styles.stageTopPillText}>{modeLabel}</Text>
          </View>

          {/* Kamera */}
          <CameraFrame
            cameraRef={cameraRef}
            status={isRecording ? 'recording' : 'preparing'}
          />

          {/* ── Instruksi challenge — teks BESAR & KONTRAS ──────────
              Harus terbaca jelas dari jarak 100 cm:
              fontSize 34, fontWeight '900', warna putih + shadow gelap  */}
          {instruction ? (
            <View style={styles.instructionBox}>
              <Text style={styles.instructionText}>{instruction}</Text>
            </View>
          ) : null}

          {isPreparing && (
            <Countdown value={machine.countdown} mode="prepare" />
          )}
        </View>

        {/* Bottom Control Sheet */}
        <View style={styles.scanSheet}>
          <View
            style={[
              styles.statePill,
              isRecording ? styles.statePillRecording : styles.statePillPreparing,
            ]}
          >
            <Ionicons
              name={isPreparing ? 'hourglass-outline' : 'radio-button-on'}
              size={14}
              color={isRecording ? Palette.danger : Palette.primary}
            />
            <Text
              style={[
                styles.stateLabel,
                isRecording ? styles.stateLabelRecording : styles.stateLabelPreparing,
              ]}
            >
              {isPreparing ? 'Bersiap…' : 'Merekam'}
            </Text>
          </View>

          {isRecording && (
            <Countdown
              value={machine.recordingCountdown}
              mode="recording"
              total={machine.challenge?.window_seconds ?? 5}
            />
          )}

          {/* Tombol batal — hanya tersedia saat recording */}
          {isRecording && (
            <TouchableOpacity style={styles.cancelButton} onPress={machine.cancel} activeOpacity={0.8}>
              <Text style={styles.cancelText}>Batal</Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Palette.canvas,
    padding: 24,
  },
  // ── Permission ──
  permCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: Palette.surface,
    borderRadius: Radii.xxl,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Palette.border,
    ...Shadows.elevated,
  },
  permIconBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Palette.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  permTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: Palette.textPrimary,
    marginBottom: 8,
    textAlign: 'center',
  },
  permDesc: {
    fontSize: 14,
    color: Palette.textMuted,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  permButton: {
    width: '100%',
    backgroundColor: Palette.primary,
    borderRadius: Radii.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 10,
    ...Shadows.primaryButton,
  },
  permButtonText: { color: Palette.textInverse, fontWeight: '700', fontSize: 15 },
  backLinkLight: { padding: 8 },
  backLinkLightText: { color: Palette.textMuted, fontSize: 14, fontWeight: '600' },

  // ── Cobalt Biometric Backdrop ──
  cobaltScreen: {
    flex: 1,
    backgroundColor: Palette.primaryDark,
  },
  cobaltCenter: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  biometricHero: {
    flex: 1,
    minHeight: 280,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 32,
  },
  ringOuter: {
    position: 'absolute',
    width: 240,
    height: 240,
    borderRadius: 120,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  ringMiddle: {
    position: 'absolute',
    width: 192,
    height: 192,
    borderRadius: 96,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
  ringCore: {
    width: 136,
    height: 136,
    borderRadius: 68,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroBadge: {
    marginTop: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Palette.glassDark,
    borderRadius: Radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: Palette.glassDarkBorder,
  },
  heroBadgeText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  bottomSheet: {
    backgroundColor: Palette.glassLightStrong,
    borderTopLeftRadius: Radii.sheet,
    borderTopRightRadius: Radii.sheet,
    paddingHorizontal: 24,
    paddingTop: 14,
    paddingBottom: 36,
    alignItems: 'center',
    gap: 10,
    borderTopWidth: 1,
    borderColor: Palette.glassLightBorder,
    ...Shadows.elevated,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: Palette.borderStrong,
    marginBottom: 8,
  },
  idleTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
  idleHint: {
    color: Palette.textMuted,
    fontSize: 14,
    marginBottom: 6,
  },
  errorBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Palette.dangerSoft,
    borderColor: Palette.dangerBorder,
    borderWidth: 1,
    borderRadius: Radii.md,
    padding: 12,
    marginVertical: 4,
  },
  errorText: {
    color: Palette.danger,
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  startButton: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Palette.primary,
    borderRadius: Radii.lg,
    paddingVertical: 16,
    marginTop: 6,
    ...Shadows.primaryButton,
  },
  startButtonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 17 },
  backLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 10,
    marginTop: 2,
  },
  backLinkText: { color: Palette.textMuted, fontSize: 14, fontWeight: '600' },

  // ── Loading states ──
  loaderRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Palette.glassDark,
    borderWidth: 1,
    borderColor: Palette.glassDarkBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statusText: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 18,
  },
  statusSub: {
    color: 'rgba(255, 255, 255, 0.78)',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
  },

  // ── Active Scan (Preparing & Recording) ──
  scanScrollContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
  },
  cameraStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingTop: 48,
    paddingBottom: 18,
    gap: 14,
  },
  stageTopPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Palette.glassDark,
    borderRadius: Radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: Palette.glassDarkBorder,
    ...Shadows.hud,
  },
  hudDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  stageTopPillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  // ── Instruksi challenge — BESAR & KONTRAS untuk 100 cm ──
  instructionBox: {
    backgroundColor: Palette.glassDarkStrong,
    borderRadius: Radii.lg,
    paddingHorizontal: 22,
    paddingVertical: 14,
    maxWidth: '94%',
    borderWidth: 1,
    borderColor: Palette.glassDarkBorder,
    ...Shadows.hud,
  },
  instructionText: {
    fontSize: 34,           // besar agar terbaca 100 cm
    fontWeight: '900',      // tebal maksimal
    color: '#FFFFFF',       // putih kontras di atas latar gelap
    textAlign: 'center',
    letterSpacing: 0.5,
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6,
    lineHeight: 42,
  },
  scanSheet: {
    backgroundColor: Palette.glassLightStrong,
    borderTopLeftRadius: Radii.sheet,
    borderTopRightRadius: Radii.sheet,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 28,
    alignItems: 'center',
    gap: 12,
    borderTopWidth: 1,
    borderColor: Palette.glassLightBorder,
    ...Shadows.elevated,
  },
  statePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: Radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  statePillPreparing: {
    backgroundColor: Palette.primarySoft,
  },
  statePillRecording: {
    backgroundColor: Palette.dangerSoft,
  },
  stateLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  stateLabelPreparing: {
    color: Palette.primary,
  },
  stateLabelRecording: {
    color: Palette.danger,
  },
  cancelButton: {
    width: '100%',
    maxWidth: 360,
    paddingVertical: 13,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.borderStrong,
    backgroundColor: Palette.surface,
    alignItems: 'center',
  },
  cancelText: {
    color: Palette.textSecondary,
    fontWeight: '700',
    fontSize: 15,
  },
});
