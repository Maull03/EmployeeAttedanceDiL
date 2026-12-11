import React from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { AdminPalette, Radius, SemanticPalette, Space } from '@/constants/theme';

export type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  style?: ViewStyle;
}

const TONE_MAP: Record<BadgeTone, { bg: string; border: string; text: string }> = {
  success: {
    bg: SemanticPalette.successTint,
    border: SemanticPalette.successBorder,
    text: SemanticPalette.success,
  },
  warning: {
    bg: SemanticPalette.warningTint,
    border: SemanticPalette.warningBorder,
    text: SemanticPalette.warning,
  },
  danger: {
    bg: SemanticPalette.dangerTint,
    border: SemanticPalette.dangerBorder,
    text: SemanticPalette.danger,
  },
  info: {
    bg: SemanticPalette.infoTint,
    border: SemanticPalette.infoBorder,
    text: SemanticPalette.info,
  },
  neutral: {
    bg: AdminPalette.surfaceMuted,
    border: AdminPalette.border,
    text: AdminPalette.textSecondary,
  },
};

export function Badge({ label, tone = 'neutral', style }: BadgeProps) {
  const palette = TONE_MAP[tone];
  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: palette.bg, borderColor: palette.border },
        style,
      ]}
    >
      <Text style={[styles.text, { color: palette.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: Space.sm,
    paddingVertical: 3,
    borderRadius: Radius.sm,
    borderWidth: 1,
  },
  text: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
});
