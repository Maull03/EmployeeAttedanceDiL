import { Ionicons } from '@expo/vector-icons';
import {
  Image,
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
  StatusBar,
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
import { Palette, Radii, Shadows } from '@/constants/theme';
import { getErrorMessage } from '@/lib/errors';
import { useAuthStore } from '@/store/auth';
import { useSettingsStore } from '@/store/settings';

const schema = z.object({
  username: z.string().min(1, 'Username wajib diisi'),
  password: z.string().min(1, 'Password wajib diisi'),
});

type FormValues = z.infer<typeof schema>;

type ConnStatus = {
  ok: boolean;
  text: string;
};

export default function AdminLoginScreen() {
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [connResult, setConnResult] = useState<ConnStatus | null>(null);
  const [focusedField, setFocusedField] = useState<string | null>(null);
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
      setConnResult({
        ok: true,
        text: `Terhubung (${res.status}) · YOLO: ${res.models.yolo ? 'Aktif' : 'Nonaktif'} · FaceNet: ${res.models.facenet ? 'Aktif' : 'Nonaktif'}`,
      });
    } catch (err: unknown) {
      setConnResult({
        ok: false,
        text: `Gagal: ${getErrorMessage(err)}`,
      });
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
    setConnResult({
      ok: true,
      text: 'Pengaturan dikembalikan ke default (.env).',
    });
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
      <StatusBar barStyle="dark-content" />
      <View style={styles.bgDecorTop} pointerEvents="none" />

      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.innerWrap}>
          {/* Logo / nama app */}
          <View style={styles.header}>
            <View style={styles.logoBadge}>
              <Image
                source={require('../../../assets/images/pt-hadi-scada-logo.png')}
                style={styles.logoImage}
                resizeMode="contain"
                accessibilityLabel="Logo PT Hadi Scada Inovasindo"
              />
            </View>
            <Text style={styles.appName}>DiL Attendance</Text>
            <View style={styles.subtitlePill}>
              <Text style={styles.subtitle}>Panel Admin</Text>
            </View>
          </View>

          {/* Error banner */}
          {serverError ? (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle" size={18} color={Palette.danger} />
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
                  style={[
                    styles.input,
                    focusedField === 'username' && styles.inputFocused,
                    errors.username && styles.inputError,
                  ]}
                  placeholder="Masukkan username"
                  placeholderTextColor={Palette.textSubtle}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={value}
                  onFocus={() => setFocusedField('username')}
                  onBlur={() => {
                    setFocusedField(null);
                    onBlur();
                  }}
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
                  style={[
                    styles.input,
                    focusedField === 'password' && styles.inputFocused,
                    errors.password && styles.inputError,
                  ]}
                  placeholder="Masukkan password"
                  placeholderTextColor={Palette.textSubtle}
                  secureTextEntry
                  value={value}
                  onFocus={() => setFocusedField('password')}
                  onBlur={() => {
                    setFocusedField(null);
                    onBlur();
                  }}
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
              activeOpacity={0.85}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <View style={styles.btnContent}>
                  <Ionicons name="log-in-outline" size={20} color="#FFFFFF" />
                  <Text style={styles.buttonText}>Masuk</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.configLink}
            onPress={openConfig}
            activeOpacity={0.75}
          >
            <Ionicons name="settings-outline" size={16} color={Palette.primary} />
            <Text style={styles.configLinkText}>Pengaturan URL Server & Tes Koneksi</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <Modal
        visible={configOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setConfigOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <View style={styles.modalIconWrap}>
                <Ionicons name="server-outline" size={20} color={Palette.primary} />
              </View>
              <Text style={styles.modalTitle}>Konfigurasi Server</Text>
            </View>

            <Text style={styles.label}>URL Server API</Text>
            <TextInput
              style={[styles.input, focusedField === 'url' && styles.inputFocused]}
              value={urlInput}
              onChangeText={setUrlInput}
              onFocus={() => setFocusedField('url')}
              onBlur={() => setFocusedField(null)}
              placeholder="http://192.168.1.2:8000/api/v1"
              placeholderTextColor={Palette.textSubtle}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />

            <Text style={[styles.label, styles.labelGap]}>Device Key</Text>
            <TextInput
              style={[styles.input, focusedField === 'key' && styles.inputFocused]}
              value={keyInput}
              onChangeText={setKeyInput}
              onFocus={() => setFocusedField('key')}
              onBlur={() => setFocusedField(null)}
              placeholder="device-key"
              placeholderTextColor={Palette.textSubtle}
              autoCapitalize="none"
              autoCorrect={false}
            />

            {connResult ? (
              <View
                style={[
                  styles.connResultBox,
                  connResult.ok ? styles.connOkBox : styles.connFailBox,
                ]}
              >
                <Ionicons
                  name={connResult.ok ? 'checkmark-circle' : 'close-circle'}
                  size={18}
                  color={connResult.ok ? Palette.success : Palette.danger}
                />
                <Text
                  style={[
                    styles.connResultText,
                    { color: connResult.ok ? Palette.success : Palette.danger },
                  ]}
                >
                  {connResult.text}
                </Text>
              </View>
            ) : null}

            <TouchableOpacity
              style={[styles.button, testingConn && styles.buttonDisabled]}
              onPress={handleSaveAndTest}
              disabled={testingConn}
              activeOpacity={0.85}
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
  flex: { flex: 1, backgroundColor: Palette.canvas },
  bgDecorTop: {
    position: 'absolute',
    top: -150,
    left: -90,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: 'rgba(10, 102, 255, 0.06)',
  },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
  },
  innerWrap: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 28,
  },
  logoBadge: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    ...Shadows.elevated,
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
  appName: {
    fontSize: 26,
    fontWeight: '800',
    color: Palette.textPrimary,
    letterSpacing: -0.4,
  },
  subtitlePill: {
    marginTop: 8,
    backgroundColor: Palette.primarySoft,
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.primary,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Palette.dangerSoft,
    borderColor: Palette.dangerBorder,
    borderWidth: 1,
    borderRadius: Radii.md,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    color: Palette.danger,
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  form: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.xl,
    padding: 24,
    borderWidth: 1,
    borderColor: Palette.border,
    ...Shadows.elevated,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.textSecondary,
    marginBottom: 6,
  },
  labelGap: {
    marginTop: 16,
  },
  input: {
    borderWidth: 1,
    borderColor: Palette.borderStrong,
    borderRadius: Radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: Palette.textPrimary,
    backgroundColor: Palette.surfaceMuted,
  },
  inputFocused: {
    borderColor: Palette.primary,
    borderWidth: 1.5,
    backgroundColor: Palette.surface,
  },
  inputError: {
    borderColor: Palette.danger,
    backgroundColor: '#FFF5F5',
  },
  fieldError: {
    color: Palette.danger,
    fontSize: 12,
    fontWeight: '500',
    marginTop: 4,
  },
  button: {
    backgroundColor: Palette.primary,
    borderRadius: Radii.md,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
    ...Shadows.primaryButton,
  },
  btnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
    marginTop: 18,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radii.pill,
    backgroundColor: Palette.glassLight,
    borderWidth: 1,
    borderColor: Palette.border,
    ...Shadows.card,
  },
  configLinkText: {
    color: Palette.primary,
    fontSize: 13,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    backgroundColor: Palette.glassLightStrong,
    borderRadius: Radii.xxl,
    padding: 24,
    borderWidth: 1,
    borderColor: Palette.glassLightBorder,
    ...Shadows.elevated,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 18,
  },
  modalIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: Palette.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
  connResultBox: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  connOkBox: {
    backgroundColor: Palette.successSoft,
    borderColor: Palette.successBorder,
  },
  connFailBox: {
    backgroundColor: Palette.dangerSoft,
    borderColor: Palette.dangerBorder,
  },
  connResultText: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
  },
  modalSecondaryBtn: {
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  modalSecondaryText: {
    color: Palette.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  modalCloseText: {
    color: Palette.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
});
