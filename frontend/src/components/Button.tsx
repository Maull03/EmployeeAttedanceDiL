import React, { useState } from 'react';
import {
  ActivityIndicator,
  Animated,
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

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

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
  { background: string; text: string }
> = {
  primary: { background: AdminPalette.primary, text: '#FFFFFF' },
  secondary: { background: AdminPalette.surfaceMuted, text: AdminPalette.primary },
  danger: { background: SemanticPalette.danger, text: '#FFFFFF' },
  ghost: { background: 'transparent', text: AdminPalette.primary },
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
  const [scaleAnim] = useState(() => new Animated.Value(1));

  const animateTo = (toValue: number) => {
    Animated.timing(scaleAnim, {
      toValue,
      duration: 110,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Animated.View style={[{ transform: [{ scale: scaleAnim }] }, style]}>
      <Pressable
        onPress={isDisabled ? undefined : onPress}
        onPressIn={() => !isDisabled && animateTo(0.98)}
        onPressOut={() => animateTo(1)}
        style={({ pressed }) => [
          styles.base,
          {
            backgroundColor: palette.background,
            opacity: isDisabled ? 0.45 : pressed ? 0.85 : 1,
          },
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
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 50,
    borderRadius: Radius.md,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: Space.sm,
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
});
