import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  StatusBar,
} from 'react-native';
import { useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useRef } from 'react';
import type { CameraView as CameraViewType } from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { KioskPalette, Radius, Space } from '@/constants/theme';
import { useScanMachine } from '@/features/attendance/useScanMachine';
import { CameraFrame } from '@/features/attendance/CameraFrame';
import { Countdown } from '@/features/attendance/Countdown';
import { ResultView } from '@/features/attendance/ResultView';
import { useAttendanceTypeStore } from '@/store/attendanceType';

export default function ScanScreen() {
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<CameraViewType | null>(null);
  const [permission, requestPermission] = useCameraPermissions();

  const attendanceType = useAttendanceTypeStore((s) => s.type);
  const machine = useScanMachine(attendanceType);

  if (!permission) {
    return (
      <View style={styles.center}>
        <StatusBar barStyle="light-content" />
        <ActivityIndicator size="large" color={KioskPalette.accent} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <StatusBar barStyle="light-content" />
        <View style={styles.permCard}>
          <View style={styles.permIconBox}>
            <Icon name="camera" size={24} color={KioskPalette.accent} />
          </View>
          <Text style={styles.permTitle}>Izin Kamera Diperlukan</Text>
          <Text style={styles.permDesc}>
            Kamera depan digunakan untuk verifikasi wajah dan active liveness saat absensi.
          </Text>
          <TouchableOpacity
            style={styles.primaryButton}
            onPress={requestPermission}
            activeOpacity={0.85}
          >
            <Text style={styles.primaryButtonText}>Izinkan Kamera</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.ghostButton} onPress={() => router.back()}>
            <Text style={styles.ghostButtonText}>Kembali ke Beranda</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (machine.state === 'result' && machine.verifyResult) {
    return (
      <ResultView
        result={machine.verifyResult}
        onRepeat={machine.backToIdle}
        onDone={machine.backToIdle}
      />
    );
  }

  if (machine.state === 'idle') {
    const modeLabel = attendanceType === 'check_in' ? 'Absen Masuk' : 'Absen Pulang';
    return (
      <View
        style={[
          styles.idleContainer,
          {
            paddingTop: Math.max(insets.top, 16) + Space.sm,
            paddingBottom: Math.max(insets.bottom, 16) + Space.lg,
          },
        ]}
      >
        <StatusBar barStyle="light-content" />

        <View style={styles.topRow}>
          <TouchableOpacity
            style={styles.backPill}
            onPress={() => router.back()}
            activeOpacity={0.75}
          >
            <Icon name="arrowLeft" size={16} color={KioskPalette.text} />
            <Text style={styles.backPillText}>Kembali</Text>
          </TouchableOpacity>
          <View style={styles.modeTag}>
            <Text style={styles.modeTagText}>{modeLabel}</Text>
          </View>
        </View>

        <View style={styles.readyCard}>
          <View style={styles.readyBadge}>
            <Icon name="scan" size={28} color={KioskPalette.accent} />
          </View>
          <Text style={styles.readyTitle}>Siap Memindai Wajah</Text>
          <Text style={styles.readySub}>
            Posisikan wajah di tengah bingkai, lalu ikuti instruksi tantangan liveness selama 5 detik.
          </Text>

          {machine.errorMessage ? (
            <View style={styles.errorBox}>
              <Icon name="alert" size={18} color="#EAA3A3" />
              <Text style={styles.errorText}>{machine.errorMessage}</Text>
            </View>
          ) : null}
        </View>

        <TouchableOpacity
          style={styles.primaryButtonFull}
          onPress={() => machine.start(cameraRef)}
          activeOpacity={0.85}
        >
          <Icon name="scan" size={20} color={KioskPalette.accentInk} />
          <Text style={styles.primaryButtonText}>Mulai Pindai</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (machine.state === 'requestingChallenge' || machine.state === 'uploading') {
    const isUploading = machine.state === 'uploading';
    return (
      <View style={styles.center}>
        <StatusBar barStyle="light-content" />
        <View style={styles.processingCard}>
          <ActivityIndicator size="large" color={KioskPalette.accent} />
          <Text style={styles.statusText}>
            {isUploading ? 'Memverifikasi Kehadiran' : 'Menyiapkan Tantangan'}
          </Text>
          <Text style={styles.statusSub}>
            {isUploading
              ? 'Server sedang memeriksa active liveness dan mencocokkan wajah…'
              : 'Meminta tantangan liveness sekali pakai dari server…'}
          </Text>
        </View>
      </View>
    );
  }

  const isPreparing = machine.state === 'preparing';
  const isRecording = machine.state === 'recording';
  const instruction = machine.challenge?.instruction ?? '';

  return (
    <View
      style={[
        styles.scanContainer,
        {
          paddingTop: Math.max(insets.top, 12) + Space.xs,
          paddingBottom: Math.max(insets.bottom, 16),
        },
      ]}
    >
      <StatusBar barStyle="light-content" />

      <View style={styles.scanHeader}>
        <View style={styles.livePill}>
          <View
            style={[
              styles.liveDot,
              isRecording ? styles.liveDotRec : styles.liveDotPrep,
            ]}
          />
          <Text style={styles.liveText}>
            {isPreparing ? 'BERSIAP' : 'MEREKAM'}
          </Text>
        </View>

        {isRecording ? (
          <TouchableOpacity
            style={styles.cancelButton}
            onPress={machine.cancel}
            activeOpacity={0.75}
          >
            <Icon name="x" size={14} color={KioskPalette.textSecondary} />
            <Text style={styles.cancelText}>Batalkan</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <CameraFrame cameraRef={cameraRef} />

      {/* High-contrast instruction kept >= 32px bold for 100cm readability */}
      {instruction ? (
        <View style={styles.instructionBox}>
          <Text style={styles.instructionText}>{instruction}</Text>
        </View>
      ) : null}

      {isPreparing ? (
        <Countdown value={machine.countdown} mode="prepare" />
      ) : null}
      {isRecording ? (
        <Countdown
          value={machine.recordingCountdown}
          mode="recording"
          total={machine.challenge?.window_seconds ?? 5}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: KioskPalette.background,
    padding: Space.xl,
  },
  permCard: {
    width: '100%',
    backgroundColor: KioskPalette.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: KioskPalette.border,
    padding: Space.xl,
    alignItems: 'center',
    gap: Space.md,
  },
  permIconBox: {
    width: 52,
    height: 52,
    borderRadius: Radius.md,
    backgroundColor: KioskPalette.surfaceElevated,
    borderWidth: 1,
    borderColor: KioskPalette.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: KioskPalette.text,
    textAlign: 'center',
  },
  permDesc: {
    fontSize: 14,
    color: KioskPalette.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: Space.sm,
  },
  primaryButton: {
    width: '100%',
    minHeight: 50,
    borderRadius: Radius.md,
    backgroundColor: KioskPalette.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.sm,
  },
  primaryButtonFull: {
    width: '100%',
    minHeight: 56,
    borderRadius: Radius.md,
    backgroundColor: KioskPalette.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.sm,
  },
  primaryButtonText: {
    color: KioskPalette.accentInk,
    fontWeight: '700',
    fontSize: 16,
  },
  ghostButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: Space.md,
  },
  ghostButtonText: {
    color: KioskPalette.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  idleContainer: {
    flex: 1,
    backgroundColor: KioskPalette.background,
    paddingHorizontal: Space.lg,
    justifyContent: 'space-between',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backPill: {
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
  backPillText: {
    color: KioskPalette.text,
    fontSize: 13,
    fontWeight: '600',
  },
  modeTag: {
    paddingHorizontal: Space.md,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    backgroundColor: KioskPalette.surfaceElevated,
    borderWidth: 1,
    borderColor: KioskPalette.accent,
  },
  modeTagText: {
    color: KioskPalette.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  readyCard: {
    backgroundColor: KioskPalette.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: KioskPalette.border,
    padding: Space.xl,
    alignItems: 'center',
    gap: Space.md,
  },
  readyBadge: {
    width: 64,
    height: 64,
    borderRadius: Radius.md,
    backgroundColor: KioskPalette.surfaceElevated,
    borderWidth: 1,
    borderColor: KioskPalette.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readyTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: KioskPalette.text,
    textAlign: 'center',
  },
  readySub: {
    fontSize: 14,
    color: KioskPalette.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  errorBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    backgroundColor: KioskPalette.dangerTint,
    borderColor: KioskPalette.danger,
    borderWidth: 1,
    borderRadius: Radius.sm,
    padding: Space.md,
    marginTop: Space.xs,
  },
  errorText: {
    flex: 1,
    color: '#F3B7B7',
    fontSize: 13,
    lineHeight: 18,
  },
  processingCard: {
    width: '100%',
    backgroundColor: KioskPalette.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: KioskPalette.border,
    padding: Space.xl,
    alignItems: 'center',
    gap: Space.md,
  },
  statusText: {
    color: KioskPalette.text,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  statusSub: {
    color: KioskPalette.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  scanContainer: {
    flex: 1,
    backgroundColor: KioskPalette.background,
    paddingHorizontal: Space.lg,
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  scanHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingHorizontal: Space.md,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    backgroundColor: KioskPalette.surface,
    borderWidth: 1,
    borderColor: KioskPalette.border,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  liveDotPrep: {
    backgroundColor: KioskPalette.warning,
  },
  liveDotRec: {
    backgroundColor: KioskPalette.danger,
  },
  liveText: {
    color: KioskPalette.text,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  cancelButton: {
    minHeight: 40,
    paddingHorizontal: Space.md,
    borderRadius: Radius.pill,
    backgroundColor: KioskPalette.surface,
    borderWidth: 1,
    borderColor: KioskPalette.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cancelText: {
    color: KioskPalette.textSecondary,
    fontWeight: '600',
    fontSize: 13,
  },
  instructionBox: {
    backgroundColor: KioskPalette.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: KioskPalette.accent,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
    alignSelf: 'stretch',
  },
  instructionText: {
    fontSize: 32,
    fontWeight: '800',
    color: KioskPalette.text,
    textAlign: 'center',
    letterSpacing: 0.3,
    lineHeight: 40,
  },
});
