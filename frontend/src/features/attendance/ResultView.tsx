/**
 * ResultView — layar penuh hasil absensi (hijau = diterima, merah = ditolak).
 * Otomatis kembali ke idle setelah 4 detik.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, StatusBar } from 'react-native';
import type { VerifyResponse } from '@/api/types';
import { REASON_MESSAGES } from '@/constants/messages';
import { Palette, Radii, Shadows } from '@/constants/theme';
import { formatWIB } from '@/lib/time';

interface ResultViewProps {
  result: VerifyResponse;
  onRepeat: () => void;
  onDone: () => void;
}

export function ResultView({ result, onRepeat, onDone }: ResultViewProps) {
  const accepted = result.status === 'accepted';

  // Otomatis kembali setelah 4 detik
  useEffect(() => {
    const timer = setTimeout(onDone, 4000);
    return () => clearTimeout(timer);
  }, [onDone]);

  const reason = result.reason;
  const message = reason
    ? (REASON_MESSAGES[reason] ?? result.message)
    : result.message;

  return (
    <View style={[styles.container, accepted ? styles.bgAccepted : styles.bgRejected]}>
      <StatusBar barStyle="light-content" />

      <View style={styles.card}>
        {/* Ikon */}
        <View style={[styles.iconRing, accepted ? styles.iconRingOk : styles.iconRingFail]}>
          <Ionicons
            name={accepted ? 'checkmark' : 'close'}
            size={38}
            color={accepted ? Palette.success : Palette.danger}
          />
        </View>

        {/* Status */}
        <Text style={styles.statusText}>
          {accepted ? 'Absensi Berhasil' : 'Absensi Ditolak'}
        </Text>

        {/* Detail */}
        {accepted && result.employee && (
          <View style={styles.detailBox}>
            <Text style={styles.name}>{result.employee.full_name}</Text>
            <View style={styles.typePill}>
              <Ionicons
                name={result.attendance?.type === 'check_in' ? 'enter-outline' : 'exit-outline'}
                size={14}
                color={Palette.success}
              />
              <Text style={styles.detail}>
                {result.attendance?.type === 'check_in' ? 'Absen Masuk' : 'Absen Pulang'}
              </Text>
            </View>
            {result.attendance?.at && (
              <Text style={styles.time}>{formatWIB(result.attendance.at)}</Text>
            )}
          </View>
        )}

        {!accepted && (
          <View style={styles.reasonBox}>
            <Text style={styles.reason}>{message}</Text>
          </View>
        )}

        {/* Tombol */}
        <View style={styles.buttons}>
          <TouchableOpacity style={styles.repeatButton} onPress={onRepeat} activeOpacity={0.8}>
            <Ionicons name="refresh-outline" size={17} color={Palette.textSecondary} />
            <Text style={styles.repeatText}>Ulangi</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.doneButton, accepted ? styles.doneOk : styles.doneFail]}
            onPress={onDone}
            activeOpacity={0.85}
          >
            <Ionicons name="checkmark-done" size={17} color="#FFFFFF" />
            <Text style={styles.doneText}>Selesai</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.autoClose}>Kembali otomatis dalam 4 detik…</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  bgAccepted: { backgroundColor: '#15803D' },
  bgRejected: { backgroundColor: Palette.danger },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: Palette.glassLightStrong,
    borderRadius: Radii.xxl,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Palette.glassLightBorder,
    ...Shadows.elevated,
  },
  iconRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  iconRingOk: {
    backgroundColor: Palette.successSoft,
  },
  iconRingFail: {
    backgroundColor: Palette.dangerSoft,
  },
  statusText: {
    fontSize: 23,
    fontWeight: '800',
    color: Palette.textPrimary,
    textAlign: 'center',
    marginBottom: 14,
  },
  detailBox: {
    width: '100%',
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Palette.border,
  },
  name: {
    fontSize: 19,
    fontWeight: '700',
    color: Palette.textPrimary,
    textAlign: 'center',
    marginBottom: 8,
  },
  typePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Palette.successSoft,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    marginBottom: 8,
  },
  detail: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.success,
    textAlign: 'center',
  },
  time: {
    fontSize: 16,
    fontWeight: '700',
    color: Palette.textSecondary,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  reasonBox: {
    width: '100%',
    backgroundColor: Palette.dangerSoft,
    borderRadius: Radii.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: Palette.dangerBorder,
  },
  reason: {
    fontSize: 14,
    color: '#991B1B',
    textAlign: 'center',
    lineHeight: 21,
    fontWeight: '600',
  },
  buttons: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 22,
    width: '100%',
  },
  repeatButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Palette.surface,
    borderRadius: Radii.md,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: Palette.borderStrong,
  },
  repeatText: { color: Palette.textSecondary, fontWeight: '700', fontSize: 15 },
  doneButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: Radii.md,
    paddingVertical: 14,
  },
  doneOk: {
    backgroundColor: Palette.successBright,
  },
  doneFail: {
    backgroundColor: Palette.danger,
  },
  doneText: { fontWeight: '700', fontSize: 15, color: Palette.textInverse },
  autoClose: {
    marginTop: 16,
    fontSize: 12,
    color: Palette.textMuted,
    fontWeight: '500',
  },
});
