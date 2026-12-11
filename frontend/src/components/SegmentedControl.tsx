import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AdminPalette, KioskPalette, Radius, Shadow } from '@/constants/theme';

export interface SegmentOption<T extends string> {
  key: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (key: T) => void;
  scheme?: 'light' | 'dark';
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  scheme = 'light',
}: SegmentedControlProps<T>) {
  const isDark = scheme === 'dark';

  return (
    <View
      style={[
        styles.track,
        {
          backgroundColor: isDark
            ? KioskPalette.surface
            : AdminPalette.surfaceSubtle,
        },
      ]}
      accessibilityRole="tablist"
    >
      {options.map((opt) => {
        const selected = opt.key === value;
        return (
          <Pressable
            key={opt.key}
            style={({ pressed }) => [
              styles.item,
              selected &&
                (isDark ? styles.thumbDark : [styles.thumbLight, Shadow.thumb]),
              !selected && pressed && styles.itemPressed,
            ]}
            onPress={() => {
              if (!selected) onChange(opt.key);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
          >
            <Text
              style={[
                styles.label,
                {
                  color: selected
                    ? isDark
                      ? KioskPalette.text
                      : AdminPalette.text
                    : isDark
                      ? KioskPalette.textSecondary
                      : AdminPalette.textSecondary,
                },
                selected && styles.labelSelected,
              ]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderRadius: Radius.sm,
    padding: 2,
    gap: 2,
  },
  item: {
    flex: 1,
    minHeight: 36,
    borderRadius: Radius.sm - 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  thumbLight: {
    backgroundColor: AdminPalette.surface,
  },
  thumbDark: {
    backgroundColor: KioskPalette.surfaceElevated,
  },
  itemPressed: {
    opacity: 0.7,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
  },
  labelSelected: {
    fontWeight: '600',
  },
});
