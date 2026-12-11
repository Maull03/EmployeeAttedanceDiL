import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AdminPalette, Space, Typography } from '@/constants/theme';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  bottom?: React.ReactNode;
}

export function ScreenHeader({ title, subtitle, right, bottom }: ScreenHeaderProps) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.wrapper, { paddingTop: Math.max(insets.top, 16) + Space.sm }]}>
      <View style={styles.row}>
        <View style={styles.titleBlock}>
          <Text style={Typography.titleLarge} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={styles.subtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {right ? <View style={styles.right}>{right}</View> : null}
      </View>
      {bottom ? <View style={styles.bottom}>{bottom}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: AdminPalette.surface,
    paddingHorizontal: Space.lg,
    paddingBottom: Space.md,
    borderBottomWidth: 1,
    borderBottomColor: AdminPalette.border,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.md,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '500',
    color: AdminPalette.textSecondary,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
  },
  bottom: {
    marginTop: Space.md,
  },
});
