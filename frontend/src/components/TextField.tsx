import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { AdminPalette, Radius, SemanticPalette, Space } from '@/constants/theme';

interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string;
}

export function TextField({
  label,
  error,
  style,
  onFocus,
  onBlur,
  ...rest
}: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const hasError = Boolean(error);

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[
          styles.input,
          focused && styles.inputFocused,
          hasError && styles.inputError,
          style,
        ]}
        placeholderTextColor={AdminPalette.textMuted}
        accessibilityLabel={label}
        accessibilityHint={error}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        {...rest}
      />
      {hasError ? (
        <Text style={styles.errorText} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: Space.md,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
    color: AdminPalette.textSecondary,
    marginBottom: 6,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: AdminPalette.separator,
    borderRadius: Radius.sm,
    paddingHorizontal: Space.md + 2,
    paddingVertical: Space.md,
    fontSize: 16,
    color: AdminPalette.text,
    backgroundColor: AdminPalette.surfaceMuted,
  },
  inputFocused: {
    borderColor: AdminPalette.primary,
    backgroundColor: AdminPalette.surface,
  },
  inputError: {
    borderColor: SemanticPalette.danger,
  },
  errorText: {
    marginTop: 5,
    fontSize: 12,
    fontWeight: '500',
    color: SemanticPalette.dangerText,
  },
});
