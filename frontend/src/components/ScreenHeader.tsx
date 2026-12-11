import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AdminPalette,
  Hairline,
  Space,
  Typography,
} from '@/constants/theme';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  bottom?: React.ReactNode;
}

export function ScreenHeader({ title, subtitle, right, bottom }: ScreenHeaderProps) {
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.wrapper,
        { paddingTop: Math.max(insets.top, 14) + Space.sm },
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.titleBlock}>
          <Text style={Typography.largeTitle} numberOfLines={1}>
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
    backgroundColor: AdminPalette.background,
    paddingHorizontal: Space.lg,
    paddingBottom: Space.md,
    borderBottomWidth: Hairline,
    borderBottomColor: AdminPalette.border,
  },
  topRow: {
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
    fontWeight: '400',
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
