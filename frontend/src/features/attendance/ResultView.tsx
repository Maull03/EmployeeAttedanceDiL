import { useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, StatusBar } from 'react-native';

import type { VerifyResponse } from '@/api/types';
import { Icon } from '@/components/Icon';
import { REASON_MESSAGES } from '@/constants/messages';
import { KioskPalette, Radius, Space } from '@/constants/theme';
import { formatWIB } from '@/lib/time';

interface ResultViewProps {
  result: VerifyResponse;
  onRepeat: () => void;
  onDone: () => void;
}

export function ResultView({ result, onRepeat, onDone }: ResultViewProps) {
  const accepted = result.status === 'accepted';

  useEffect(() => {
    const timer = setTimeout(onDone, 4000);
    return () => clearTimeout(timer);
  }, [onDone]);

  const reason = result.reason;
  const message = reason
    ? (REASON_MESSAGES[reason] ?? result.message)
    : result.message;

  const accentColor = accepted ? KioskPalette.success : KioskPalette.danger;
  const tintBg = accepted ? KioskPalette.successTint : KioskPalette.dangerTint;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />

      <View style={[styles.card, { borderColor: accentColor }]}>
        <View style={[styles.iconCircle, { backgroundColor: tintBg, borderColor: accentColor }]}>
          <Icon
            name={accepted ? 'check' : 'x'}
            size={30}
            color={accepted ? '#5CD6A8' : '#F08C8C'}
          />
        </View>

        <View style={[styles.statusBadge, { backgroundColor: tintBg }]}>
          <Text style={[styles.statusBadgeText, { color: accepted ? '#5CD6A8' : '#F08C8C' }]}>
            {accepted ? 'TERVERIFIKASI' : 'DITOLAK'}
          </Text>
        </View>

        <Text style={styles.statusText}>
          {accepted ? 'Absensi Berhasil' : 'Absensi Ditolak'}
        </Text>

        {accepted && result.employee ? (
          <View style={styles.detailCard}>
            <Text style={styles.name}>{result.employee.full_name}</Text>
            <Text style={styles.code}>{result.employee.employee_code}</Text>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Jenis</Text>
              <Text style={styles.metaValue}>
                {result.attendance?.type === 'check_in' ? 'Absen Masuk' : 'Absen Pulang'}
              </Text>
            </View>
            {result.attendance?.at ? (
              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>Waktu (WIB)</Text>
                <Text style={[styles.metaValue, styles.tabular]}>
                  {formatWIB(result.attendance.at)}
                </Text>
              </View>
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
      </View>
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
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    padding: Space.xl,
    alignItems: 'center',
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Space.md,
  },
  statusBadge: {
    paddingHorizontal: Space.md,
    paddingVertical: 4,
    borderRadius: Radius.pill,
    marginBottom: Space.sm,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  statusText: {
    fontSize: 24,
    fontWeight: '700',
    color: KioskPalette.text,
    textAlign: 'center',
    marginBottom: Space.lg,
  },
  detailCard: {
    width: '100%',
    backgroundColor: KioskPalette.background,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: KioskPalette.border,
    padding: Space.lg,
    gap: Space.sm,
  },
  name: {
    fontSize: 18,
    fontWeight: '700',
    color: KioskPalette.text,
    textAlign: 'center',
  },
  code: {
    fontSize: 13,
    color: KioskPalette.textSecondary,
    textAlign: 'center',
    marginBottom: Space.xs,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: KioskPalette.border,
    paddingTop: Space.sm,
  },
  metaLabel: {
    fontSize: 13,
    color: KioskPalette.textSecondary,
  },
  metaValue: {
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
    color: '#F3B7B7',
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
    minHeight: 48,
    backgroundColor: KioskPalette.surfaceElevated,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: KioskPalette.borderStrong,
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
    minHeight: 48,
    backgroundColor: KioskPalette.accent,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: {
    fontWeight: '700',
    fontSize: 15,
    color: KioskPalette.accentInk,
  },
  autoClose: {
    marginTop: Space.md,
    fontSize: 12,
    color: KioskPalette.textMuted,
  },
});
