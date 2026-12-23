import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Palette } from '@/constants/theme';

interface LoadingProps {
  text?: string;
}

export function Loading({ text }: LoadingProps) {
  return (
    <View style={styles.container}>
      <View style={styles.spinnerWrap}>
        <ActivityIndicator size="large" color={Palette.primary} />
      </View>
      {text ? <Text style={styles.text}>{text}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: Palette.canvas,
  },
  spinnerWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Palette.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    marginTop: 14,
    fontSize: 14,
    fontWeight: '500',
    color: Palette.textMuted,
    textAlign: 'center',
  },
});
