import { useEffect, useState } from 'react';
import {
  Animated,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
} from 'react-native';

import type { VerifyResponse } from '@/api/types';
import { Icon } from '@/components/Icon';
import { REASON_MESSAGES } from '@/constants/messages';
import { Hairline, KioskPalette, Radius, Space } from '@/constants/theme';
import { formatWIB } from '@/lib/time';

interface ResultViewProps {
  result: VerifyResponse;
  onRepeat: () => void;
  onDone: () => void;
}

export function ResultView({ result, onRepeat, onDone }: ResultViewProps) {
  const accepted = result.status === 'accepted';
  const [fade] = useState(() => new Animated.Value(0));
  const [scale] = useState(() => new Animated.Value(0.95));

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fade, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
    ]).start();

    const timer = setTimeout(onDone, 4000);
    return () => clearTimeout(timer);
  }, [fade, scale, onDone]);

  const reason = result.reason;
  const message = reason
    ? (REASON_MESSAGES[reason] ?? result.message)
    : result.message;

  const statusColor = accepted ? KioskPalette.success : KioskPalette.danger;
  const statusTint = accepted ? KioskPalette.successTint : KioskPalette.dangerTint;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />

      <Animated.View
        style={[
          styles.card,
          { opacity: fade, transform: [{ scale }] },
        ]}
      >
        <View style={[styles.iconCircle, { backgroundColor: statusTint }]}>
          <Icon name={accepted ? 'check' : 'x'} size={28} color={statusColor} />
        </View>

        <Text style={[styles.statusCaption, { color: statusColor }]}>
          {accepted ? 'Terverifikasi' : 'Verifikasi Ditolak'}
        </Text>

        <Text style={styles.statusText}>
          {accepted ? 'Absensi Berhasil' : 'Absensi Ditolak'}
        </Text>

        {accepted && result.employee ? (
          <View style={styles.detailGroup}>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Nama</Text>
              <Text style={styles.detailValue}>{result.employee.full_name}</Text>
            </View>
            <View style={styles.detailDivider} />
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Kode</Text>
              <Text style={styles.detailValue}>{result.employee.employee_code}</Text>
            </View>
            <View style={styles.detailDivider} />
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Jenis</Text>
              <Text style={styles.detailValue}>
                {result.attendance?.type === 'check_in' ? 'Absen Masuk' : 'Absen Pulang'}
              </Text>
            </View>
            {result.attendance?.at ? (
              <>
                <View style={styles.detailDivider} />
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Waktu (WIB)</Text>
                  <Text style={[styles.detailValue, styles.tabular]}>
                    {formatWIB(result.attendance.at)}
                  </Text>
                </View>
              </>
            ) : null}
          </View>
        ) : null}

        {!accepted ? (
          <View style={styles.reasonBox}>
            <Text style={styles.reasonText}>{message}</Text>
          </View>
        ) : null}

        <View style={styles.buttons}>
          <TouchableOpacity
            style={styles.repeatButton}
            onPress={onRepeat}
            activeOpacity={0.8}
          >
            <Text style={styles.repeatText}>Ulangi</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.doneButton}
            onPress={onDone}
            activeOpacity={0.85}
          >
            <Text style={styles.doneText}>Selesai</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.autoClose}>Kembali otomatis dalam 4 detik</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: KioskPalette.background,
    padding: Space.lg,
  },
  card: {
    width: '100%',
    backgroundColor: KioskPalette.surface,
    borderRadius: Radius.xl,
    padding: Space.xl,
    alignItems: 'center',
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Space.md,
  },
  statusCaption: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 4,
  },
  statusText: {
    fontSize: 24,
    fontWeight: '700',
    color: KioskPalette.text,
    textAlign: 'center',
    letterSpacing: -0.3,
    marginBottom: Space.lg,
  },
  detailGroup: {
    width: '100%',
    backgroundColor: KioskPalette.background,
    borderRadius: Radius.md,
    paddingHorizontal: Space.lg,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Space.md,
  },
  detailDivider: {
    height: Hairline,
    backgroundColor: KioskPalette.borderStrong,
  },
  detailLabel: {
    fontSize: 14,
    color: KioskPalette.textSecondary,
  },
  detailValue: {
    fontSize: 14,
    fontWeight: '600',
    color: KioskPalette.text,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  reasonBox: {
    width: '100%',
    backgroundColor: KioskPalette.dangerTint,
    borderRadius: Radius.md,
    padding: Space.lg,
  },
  reasonText: {
    fontSize: 15,
    color: '#FF9E99',
    textAlign: 'center',
    lineHeight: 22,
    fontWeight: '500',
  },
  buttons: {
    width: '100%',
    flexDirection: 'row',
    gap: Space.md,
    marginTop: Space.xl,
  },
  repeatButton: {
    flex: 1,
    minHeight: 50,
    backgroundColor: KioskPalette.surfaceElevated,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  repeatText: {
    color: KioskPalette.text,
    fontWeight: '600',
    fontSize: 15,
  },
  doneButton: {
    flex: 1,
    minHeight: 50,
    backgroundColor: KioskPalette.accent,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: {
    fontWeight: '600',
    fontSize: 15,
    color: KioskPalette.accentInk,
  },
  autoClose: {
    marginTop: Space.md,
    fontSize: 12,
    color: KioskPalette.textMuted,
  },
});
