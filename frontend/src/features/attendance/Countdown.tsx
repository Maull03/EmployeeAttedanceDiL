/**
 * Countdown — penghitung mundur (3-2-1 preparing, atau bar recording).
 */
import { View, Text, StyleSheet } from 'react-native';
import { Palette, Radii } from '@/constants/theme';

interface CountdownProps {
  value: number;
  /** 'prepare' = angka besar, 'recording' = bar progres */
  mode: 'prepare' | 'recording';
  total?: number;
}

export function Countdown({ value, mode, total = 5 }: CountdownProps) {
  if (mode === 'prepare') {
    return (
      <View style={styles.prepareContainer}>
        <View style={styles.prepareBadge}>
          <Text style={styles.prepareNumber}>{value}</Text>
        </View>
      </View>
    );
  }

  const progress = Math.max(0, Math.min(1, value / total));

  return (
    <View style={styles.recordingContainer}>
      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${progress * 100}%` }]} />
      </View>
      <Text style={styles.recordingText}>
        Merekam… {value}s
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  prepareContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 4,
  },
  prepareBadge: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: Palette.glassDarkStrong,
    borderWidth: 1.5,
    borderColor: Palette.glassDarkBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  prepareNumber: {
    fontSize: 44,
    fontWeight: '900',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  recordingContainer: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: Palette.surfaceMuted,
    borderRadius: Radii.md,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  barTrack: {
    height: 7,
    backgroundColor: Palette.surfaceSubtle,
    borderRadius: 4,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    backgroundColor: Palette.danger,
    borderRadius: 4,
  },
  recordingText: {
    color: Palette.textPrimary,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
