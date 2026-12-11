import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type PressableProps,
} from 'react-native';
import { Palette, Radii, Shadows } from '@/constants/theme';

type Variant = 'primary' | 'danger' | 'secondary';

interface ButtonProps extends Omit<PressableProps, 'style'> {
  title: string;
  variant?: Variant;
  disabled?: boolean;
  loading?: boolean;
}

const VARIANT_STYLES: Record<
  Variant,
  { background: string; text: string; border?: string }
> = {
  primary: { background: Palette.primary, text: Palette.textInverse },
  danger: { background: Palette.danger, text: Palette.textInverse },
  secondary: {
    background: Palette.primarySoft,
    text: Palette.primary,
    border: Palette.primaryBorder,
  },
};

export function Button({
  title,
  variant = 'primary',
  disabled = false,
  loading = false,
  onPress,
  ...rest
}: ButtonProps) {
  const colors = VARIANT_STYLES[variant];
  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={isDisabled ? undefined : onPress}
      style={({ pressed }) => [
        styles.base,
        variant === 'primary' && !isDisabled && Shadows.primaryButton,
        {
          backgroundColor: colors.background,
          borderColor: colors.border ?? colors.background,
          borderWidth: colors.border ? 1 : 0,
          opacity: isDisabled ? 0.5 : pressed ? 0.88 : 1,
          transform: [{ scale: pressed && !isDisabled ? 0.985 : 1 }],
        },
      ]}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={colors.text}
          accessibilityLabel="Memuat"
        />
      ) : (
        <Text style={[styles.label, { color: colors.text }]}>{title}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 50,
    borderRadius: Radii.md,
    paddingHorizontal: 20,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  label: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
});
