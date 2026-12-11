import React from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';

import { AdminPalette, KioskPalette } from '@/constants/theme';

interface SurfaceMaterialProps {
  children: React.ReactNode;
  scheme?: 'light' | 'dark';
  style?: StyleProp<ViewStyle>;
}

/**
 * Selective translucent surface for toolbars and floating HUD controls.
 * Uses native iOS Liquid Glass only when available, falling back to lightweight
 * semi-translucent/solid surfaces on Android to preserve smooth 60fps camera rendering.
 */
export function SurfaceMaterial({
  children,
  scheme = 'light',
  style,
}: SurfaceMaterialProps) {
  if (Platform.OS === 'ios' && isLiquidGlassAvailable()) {
    return (
      <GlassView
        glassEffectStyle="regular"
        colorScheme={scheme}
        style={style}
      >
        {children}
      </GlassView>
    );
  }

  return (
    <View
      style={[
        {
          backgroundColor:
            scheme === 'dark' ? KioskPalette.hudGlass : AdminPalette.surface,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
