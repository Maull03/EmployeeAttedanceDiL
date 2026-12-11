import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AdminPalette, Radius, SemanticPalette, Space } from '@/constants/theme';
import { Button } from './Button';
import { Icon } from './Icon';

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = 'Gagal memuat data',
  message = 'Terjadi kesalahan saat menghubungi server. Periksa koneksi Anda.',
  onRetry,
}: ErrorStateProps) {
  return (
    <View style={styles.container}>
      <View style={styles.iconBox}>
        <Icon name="alert" size={22} color={SemanticPalette.danger} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      {onRetry ? (
        <Button
          title="Coba Lagi"
          onPress={onRetry}
          variant="secondary"
          icon="refresh"
          style={styles.button}
        />
      ) : null}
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
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: Radius.md,
    backgroundColor: SemanticPalette.dangerTint,
    borderWidth: 1,
    borderColor: SemanticPalette.dangerBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Space.md,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: AdminPalette.text,
    textAlign: 'center',
    marginBottom: 4,
  },
  message: {
    fontSize: 14,
    color: AdminPalette.textSecondary,
    textAlign: 'center',
    marginBottom: Space.lg,
    lineHeight: 20,
    maxWidth: 280,
  },
  button: {
    minWidth: 148,
  },
});
