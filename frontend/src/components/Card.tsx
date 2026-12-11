import React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';

import { AdminPalette, Radius, Shadow, Space } from '@/constants/theme';

interface CardProps extends ViewProps {
  children: React.ReactNode;
  variant?: 'default' | 'muted' | 'elevated';
}

export function Card({
  children,
  style,
  variant = 'default',
  ...rest
}: CardProps) {
  return (
    <View
      style={[
        styles.card,
        variant === 'muted' && styles.muted,
        variant === 'elevated' && Shadow.subtle,
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: AdminPalette.surface,
    borderRadius: Radius.md,
    padding: Space.lg,
    borderWidth: 1,
    borderColor: AdminPalette.border,
  },
  muted: {
    backgroundColor: AdminPalette.surfaceMuted,
    borderColor: AdminPalette.border,
  },
});
