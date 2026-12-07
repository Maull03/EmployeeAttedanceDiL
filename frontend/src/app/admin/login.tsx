import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Modal,
  Alert,
} from 'react-native';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { login } from '@/api/auth';
import { getHealth } from '@/api/health';
import { getErrorMessage } from '@/lib/errors';
import { useAuthStore } from '@/store/auth';
import { useSettingsStore } from '@/store/settings';

const schema = z.object({
  username: z.string().min(1, 'Username wajib diisi'),
  password: z.string().min(1, 'Password wajib diisi'),
});

type FormValues = z.infer<typeof schema>;

export default function AdminLoginScreen() {
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [connResult, setConnResult] = useState<string | null>(null);
  const setToken = useAuthStore((s) => s.setToken);
  const { baseUrl, deviceKey, setBaseUrl, setDeviceKey, resetSettings } =
    useSettingsStore();
  const [urlInput, setUrlInput] = useState(baseUrl);
  const [keyInput, setKeyInput] = useState(deviceKey);

  const openConfig = () => {
    setUrlInput(baseUrl);
    setKeyInput(deviceKey);
    setConnResult(null);
    setConfigOpen(true);
  };

  const handleSaveAndTest = async () => {
    const cleanUrl = urlInput.trim();
    const cleanKey = keyInput.trim();
    if (!cleanUrl || !cleanKey) {
      Alert.alert('Validasi', 'URL Server dan Device Key wajib diisi.');
      return;
    }
    setTestingConn(true);
    setConnResult(null);
    try {
      await setBaseUrl(cleanUrl);
      await setDeviceKey(cleanKey);
      queryClient.invalidateQueries({ queryKey: ['health'] });
      const res = await getHealth();
      setConnResult(
        `✅ Terhubung (${res.status}) · YOLO:${res.models.yolo ? '✔' : '✗'} · FaceNet:${res.models.facenet ? '✔' : '✗'}`,
      );
    } catch (err: unknown) {
      setConnResult(`❌ Gagal: ${getErrorMessage(err)}`);
    } finally {
      setTestingConn(false);
    }
  };

  const handleResetEnv = async () => {
    await resetSettings();
    const latest = useSettingsStore.getState();
    setUrlInput(latest.baseUrl);
    setKeyInput(latest.deviceKey);
    queryClient.invalidateQueries({ queryKey: ['health'] });
    setConnResult('Pengaturan dikembalikan ke default (.env).');
  };

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { username: '', password: '' },
  });

  const onSubmit = async (data: FormValues) => {
    setServerError(null);
    try {
      const res = await login(data);
      // Simpan token dan username ke SecureStore
      await SecureStore.setItemAsync('auth_token', res.access_token);
      await SecureStore.setItemAsync('auth_username', data.username);
      // Update Zustand store
      await setToken(res.access_token, data.username);
      router.replace('/admin/(tabs)/employees');
    } catch (err: unknown) {
      const status =
        (err as { response?: { status?: number } })?.response?.status;
      if (status === 401) {
        setServerError('Username atau password salah');
      } else {
        setServerError('Terjadi kesalahan. Periksa koneksi server.');
      }
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        {/* Logo / nama app */}
        <View style={styles.header}>
          <Text style={styles.appIcon}>📋</Text>
          <Text style={styles.appName}>DiL Attendance</Text>
          <Text style={styles.subtitle}>Panel Admin</Text>
        </View>

        {/* Error banner */}
        {serverError ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{serverError}</Text>
          </View>
        ) : null}

        {/* Form */}
        <View style={styles.form}>
          {/* Username */}
          <Text style={styles.label}>Username</Text>
          <Controller
            control={control}
            name="username"
            render={({ field: { onChange, onBlur, value } }) => (
              <TextInput
                style={[styles.input, errors.username && styles.inputError]}
                placeholder="Masukkan username"
                autoCapitalize="none"
                autoCorrect={false}
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                editable={!isSubmitting}
              />
            )}
          />
          {errors.username ? (
            <Text style={styles.fieldError}>{errors.username.message}</Text>
          ) : null}

          {/* Password */}
          <Text style={[styles.label, styles.labelGap]}>Password</Text>
          <Controller
            control={control}
            name="password"
            render={({ field: { onChange, onBlur, value } }) => (
              <TextInput
                style={[styles.input, errors.password && styles.inputError]}
                placeholder="Masukkan password"
                secureTextEntry
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                editable={!isSubmitting}
              />
            )}
          />
          {errors.password ? (
            <Text style={styles.fieldError}>{errors.password.message}</Text>
          ) : null}

          {/* Submit */}
          <TouchableOpacity
            style={[styles.button, isSubmitting && styles.buttonDisabled]}
            onPress={() => handleSubmit(onSubmit)()}
            disabled={isSubmitting}
            activeOpacity={0.8}
          >
            {isSubmitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.buttonText}>Masuk</Text>
            )}
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.configLink}
          onPress={openConfig}
          activeOpacity={0.75}
        >
          <Text style={styles.configLinkText}>⚙ Pengaturan URL Server & Tes Koneksi</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal
        visible={configOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setConfigOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Konfigurasi Server</Text>

            <Text style={styles.label}>URL Server API</Text>
            <TextInput
              style={styles.input}
              value={urlInput}
              onChangeText={setUrlInput}
              placeholder="http://192.168.1.2:8000/api/v1"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />

            <Text style={[styles.label, styles.labelGap]}>Device Key</Text>
            <TextInput
              style={styles.input}
              value={keyInput}
              onChangeText={setKeyInput}
              placeholder="device-key"
              autoCapitalize="none"
              autoCorrect={false}
            />

            {connResult ? (
              <Text style={styles.connResultText}>{connResult}</Text>
            ) : null}

            <TouchableOpacity
              style={[styles.button, testingConn && styles.buttonDisabled]}
              onPress={handleSaveAndTest}
              disabled={testingConn}
            >
              {testingConn ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.buttonText}>Simpan & Tes Koneksi</Text>
              )}
            </TouchableOpacity>

            <View style={styles.modalActions}>
              <TouchableOpacity onPress={handleResetEnv} style={styles.modalSecondaryBtn}>
                <Text style={styles.modalSecondaryText}>Reset ke .env</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setConfigOpen(false)}
                style={styles.modalSecondaryBtn}
              >
                <Text style={styles.modalCloseText}>Tutup</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#f5f6fa' },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
  },
  header: {
    alignItems: 'center',
    marginBottom: 36,
  },
  appIcon: {
    fontSize: 56,
    marginBottom: 8,
  },
  appName: {
    fontSize: 28,
    fontWeight: '700',
    color: '#1a1a2e',
    letterSpacing: 0.5,
  },
  subtitle: {
    fontSize: 14,
    color: '#6b7280',
    marginTop: 4,
  },
  errorBanner: {
    backgroundColor: '#fef2f2',
    borderColor: '#fca5a5',
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    color: '#dc2626',
    fontSize: 14,
    textAlign: 'center',
  },
  form: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 24,
    shadowColor: '#000',
    shadowOpacity: 0.07,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 8,
    elevation: 3,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 6,
  },
  labelGap: {
    marginTop: 16,
  },
  input: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: '#111827',
    backgroundColor: '#f9fafb',
  },
  inputError: {
    borderColor: '#ef4444',
  },
  fieldError: {
    color: '#ef4444',
    fontSize: 12,
    marginTop: 4,
  },
  button: {
    backgroundColor: '#2563eb',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 24,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  configLink: {
    marginTop: 20,
    alignItems: 'center',
    padding: 8,
  },
  configLinkText: {
    color: '#2563eb',
    fontSize: 13,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 14,
  },
  connResultText: {
    marginTop: 12,
    fontSize: 13,
    color: '#374151',
    backgroundColor: '#f3f4f6',
    padding: 10,
    borderRadius: 8,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
  },
  modalSecondaryBtn: {
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  modalSecondaryText: {
    color: '#2563eb',
    fontSize: 13,
    fontWeight: '600',
  },
  modalCloseText: {
    color: '#6b7280',
    fontSize: 13,
    fontWeight: '600',
  },
});
