import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { AdminPalette, Space } from '@/constants/theme';

interface LoadingProps {
  text?: string;
}

export function Loading({ text = 'Memuat data…' }: LoadingProps) {
  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color={AdminPalette.primary} />
      {text ? <Text style={styles.text}>{text}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Space.xl,
  },
  text: {
    marginTop: Space.md,
    fontSize: 14,
    fontWeight: '500',
    color: AdminPalette.textSecondary,
    textAlign: 'center',
  },
});
