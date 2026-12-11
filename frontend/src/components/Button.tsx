import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import {
  AdminPalette,
  Radius,
  SemanticPalette,
  Space,
} from '@/constants/theme';
import { Icon, type IconName } from './Icon';

type Variant = 'primary' | 'accent' | 'secondary' | 'danger' | 'ghost';

interface ButtonProps extends Omit<PressableProps, 'style'> {
  title: string;
  variant?: Variant;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}

const VARIANT_STYLES: Record<
  Variant,
  { background: string; text: string; border?: string }
> = {
  primary: { background: AdminPalette.primary, text: '#FFFFFF' },
  accent: { background: AdminPalette.accent, text: '#FFFFFF' },
  danger: {
    background: SemanticPalette.danger,
    text: '#FFFFFF',
  },
  secondary: {
    background: AdminPalette.surface,
    text: AdminPalette.primary,
    border: AdminPalette.borderStrong,
  },
  ghost: {
    background: 'transparent',
    text: AdminPalette.textSecondary,
  },
};

export function Button({
  title,
  variant = 'primary',
  icon,
  disabled = false,
  loading = false,
  onPress,
  style,
  ...rest
}: ButtonProps) {
  const palette = VARIANT_STYLES[variant];
  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={isDisabled ? undefined : onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: palette.background,
          borderColor: palette.border ?? 'transparent',
          borderWidth: palette.border ? 1 : 0,
          opacity: isDisabled ? 0.5 : pressed ? 0.86 : 1,
        },
        style,
      ]}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={palette.text}
          accessibilityLabel="Memuat"
        />
      ) : (
        <>
          {icon ? <Icon name={icon} size={17} color={palette.text} /> : null}
          <Text style={[styles.label, { color: palette.text }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    borderRadius: Radius.md,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: Space.sm,
  },
  label: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
});
