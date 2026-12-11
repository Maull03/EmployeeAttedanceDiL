import { View, Text, StyleSheet } from 'react-native';

import { KioskPalette, Radius, Space } from '@/constants/theme';

interface CountdownProps {
  value: number;
  mode: 'prepare' | 'recording';
  total?: number;
}

export function Countdown({ value, mode, total = 5 }: CountdownProps) {
  if (mode === 'prepare') {
    return (
      <View style={styles.prepareContainer}>
        <Text style={styles.prepareNumber}>{value}</Text>
        <Text style={styles.prepareHint}>Bersiap melihat ke kamera</Text>
      </View>
    );
  }

  const progress = Math.max(0, Math.min(1, value / total));

  return (
    <View style={styles.recordingContainer}>
      <View style={styles.recordingRow}>
        <Text style={styles.recordingLabel}>Merekam verifikasi liveness</Text>
        <Text style={styles.recordingTime}>{value} dtk</Text>
      </View>
      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${progress * 100}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  prepareContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: Space.xs,
  },
  prepareNumber: {
    fontSize: 60,
    fontWeight: '700',
    color: KioskPalette.accent,
    fontVariant: ['tabular-nums'],
    lineHeight: 66,
  },
  prepareHint: {
    fontSize: 13,
    fontWeight: '500',
    color: KioskPalette.textSecondary,
  },
  recordingContainer: {
    backgroundColor: KioskPalette.surface,
    borderRadius: Radius.md,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
    gap: Space.sm,
  },
  recordingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recordingLabel: {
    color: KioskPalette.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  recordingTime: {
    color: KioskPalette.text,
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  barTrack: {
    height: 5,
    backgroundColor: KioskPalette.surfaceElevated,
    borderRadius: 3,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    backgroundColor: KioskPalette.accent,
    borderRadius: 3,
  },
});
