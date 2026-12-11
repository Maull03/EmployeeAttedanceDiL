import React from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { AdminPalette, Radius, SemanticPalette, Space } from '@/constants/theme';

export type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  style?: ViewStyle;
}

const TONE_MAP: Record<BadgeTone, { bg: string; text: string }> = {
  success: {
    bg: SemanticPalette.successTint,
    text: SemanticPalette.successText,
  },
  warning: {
    bg: SemanticPalette.warningTint,
    text: SemanticPalette.warningText,
  },
  danger: {
    bg: SemanticPalette.dangerTint,
    text: SemanticPalette.dangerText,
  },
  info: {
    bg: SemanticPalette.infoTint,
    text: SemanticPalette.infoText,
  },
  neutral: {
    bg: AdminPalette.surfaceMuted,
    text: AdminPalette.textSecondary,
  },
};

export function Badge({ label, tone = 'neutral', style }: BadgeProps) {
  const palette = TONE_MAP[tone];
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }, style]}>
      <Text style={[styles.text, { color: palette.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: Space.sm + 2,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  text: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
});
