import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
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
import { router, type Href } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { login } from '@/api/auth';
import { getHealth } from '@/api/health';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Icon } from '@/components/Icon';
import { TextField } from '@/components/TextField';
import {
  AdminPalette,
  Hairline,
  Radius,
  SemanticPalette,
  Space,
} from '@/constants/theme';
import { getErrorMessage } from '@/lib/errors';
import { useAuthStore } from '@/store/auth';
import { useSettingsStore } from '@/store/settings';

const schema = z.object({
  username: z.string().min(1, 'Username wajib diisi'),
  password: z.string().min(1, 'Password wajib diisi'),
});

type FormValues = z.infer<typeof schema>;

export default function AdminLoginScreen() {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [connResult, setConnResult] = useState<{ ok: boolean; text: string } | null>(null);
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
        text: `Terhubung (${res.status}) · YOLO ${res.models.yolo ? 'Aktif' : 'Off'} · FaceNet ${res.models.facenet ? 'Aktif' : 'Off'}`,
      });
    } catch (err: unknown) {
      setConnResult({
        ok: false,
        text: `Gagal terhubung: ${getErrorMessage(err)}`,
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
      await SecureStore.setItemAsync('auth_token', res.access_token);
      await SecureStore.setItemAsync('auth_username', data.username);
      await setToken(res.access_token, data.username);
      router.replace('/admin/(tabs)' as Href);
    } catch (err: unknown) {
      const status =
        (err as { response?: { status?: number } })?.response?.status;
      if (status === 401) {
        setServerError('Username atau password salah.');
      } else {
        setServerError('Gagal menghubungi server. Periksa URL dan koneksi Anda.');
      }
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <StatusBar barStyle="dark-content" />

      <View
        style={[
          styles.topNav,
          { paddingTop: Math.max(insets.top, 12) + Space.xs },
        ]}
      >
        <TouchableOpacity
          style={styles.backKiosk}
          onPress={() => router.replace('/')}
          activeOpacity={0.7}
        >
          <Icon name="chevronLeft" size={18} color={AdminPalette.primary} />
          <Text style={styles.backKioskText}>Kiosk</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingBottom: Math.max(insets.bottom, 24) },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <View style={styles.logoMark}>
            <Icon name="shield" size={24} color={AdminPalette.primary} />
          </View>
          <Text style={styles.appName}>Masuk Admin</Text>
          <Text style={styles.subtitle}>
            Sistem Absensi Wajah · PT Hadi Scada Inovasindo
          </Text>
        </View>

        {serverError ? (
          <View style={styles.errorBanner}>
            <Icon name="alert" size={16} color={SemanticPalette.dangerText} />
            <Text style={styles.errorText}>{serverError}</Text>
          </View>
        ) : null}

        <Card variant="elevated" style={styles.formCard}>
          <Controller
            control={control}
            name="username"
            render={({ field: { onChange, onBlur, value } }) => (
              <TextField
                label="Username"
                placeholder="Masukkan username admin"
                autoCapitalize="none"
                autoCorrect={false}
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                editable={!isSubmitting}
                error={errors.username?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="password"
            render={({ field: { onChange, onBlur, value } }) => (
              <TextField
                label="Password"
                placeholder="Masukkan password"
                secureTextEntry
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                editable={!isSubmitting}
                error={errors.password?.message}
              />
            )}
          />

          <Button
            title="Masuk"
            onPress={() => handleSubmit(onSubmit)()}
            loading={isSubmitting}
            style={styles.submitBtn}
          />
        </Card>

        <TouchableOpacity
          style={styles.configLink}
          onPress={openConfig}
          activeOpacity={0.7}
        >
          <Icon name="sliders" size={15} color={AdminPalette.primary} />
          <Text style={styles.configLinkText}>Konfigurasi Server & Tes Koneksi</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal
        visible={configOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setConfigOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <Card variant="elevated" style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Konfigurasi Server</Text>
              <TouchableOpacity
                onPress={() => setConfigOpen(false)}
                style={styles.closeBtn}
                accessibilityLabel="Tutup"
              >
                <Icon name="x" size={15} color={AdminPalette.textSecondary} />
              </TouchableOpacity>
            </View>

            <TextField
              label="URL Server API"
              value={urlInput}
              onChangeText={setUrlInput}
              placeholder="http://192.168.1.10:8000/api/v1"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />

            <TextField
              label="Device Key"
              value={keyInput}
              onChangeText={setKeyInput}
              placeholder="device-key"
              autoCapitalize="none"
              autoCorrect={false}
            />

            {connResult ? (
              <View
                style={[
                  styles.connResultBox,
                  connResult.ok ? styles.connOk : styles.connFail,
                ]}
              >
                <Text
                  style={[
                    styles.connResultText,
                    {
                      color: connResult.ok
                        ? SemanticPalette.successText
                        : SemanticPalette.dangerText,
                    },
                  ]}
                >
                  {connResult.text}
                </Text>
              </View>
            ) : null}

            <Button
              title="Simpan & Tes Koneksi"
              onPress={handleSaveAndTest}
              loading={testingConn}
              style={styles.modalPrimaryBtn}
            />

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
          </Card>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: AdminPalette.background,
  },
  topNav: {
    paddingHorizontal: Space.md,
    alignItems: 'flex-start',
  },
  backKiosk: {
    minHeight: 44,
    paddingHorizontal: Space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  backKioskText: {
    fontSize: 16,
    fontWeight: '500',
    color: AdminPalette.primary,
  },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Space.lg,
    paddingTop: Space.md,
  },
  header: {
    alignItems: 'center',
    marginBottom: Space.xl,
  },
  logoMark: {
    width: 54,
    height: 54,
    borderRadius: Radius.lg,
    backgroundColor: AdminPalette.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Space.md,
  },
  appName: {
    fontSize: 28,
    fontWeight: '700',
    color: AdminPalette.text,
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 14,
    color: AdminPalette.textSecondary,
    marginTop: 4,
    textAlign: 'center',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    backgroundColor: SemanticPalette.dangerTint,
    borderRadius: Radius.md,
    padding: Space.md,
    marginBottom: Space.md,
  },
  errorText: {
    flex: 1,
    color: SemanticPalette.dangerText,
    fontSize: 13,
    fontWeight: '500',
  },
  formCard: {
    borderRadius: Radius.lg,
    padding: Space.lg,
  },
  submitBtn: {
    marginTop: Space.xs,
  },
  configLink: {
    marginTop: Space.lg,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  configLinkText: {
    color: AdminPalette.primary,
    fontSize: 15,
    fontWeight: '500',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 17, 20, 0.4)',
    justifyContent: 'center',
    padding: Space.lg,
  },
  modalCard: {
    borderRadius: Radius.lg,
    padding: Space.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Space.md,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: AdminPalette.text,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: AdminPalette.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connResultBox: {
    padding: Space.md,
    borderRadius: Radius.sm,
    marginBottom: Space.md,
  },
  connOk: {
    backgroundColor: SemanticPalette.successTint,
  },
  connFail: {
    backgroundColor: SemanticPalette.dangerTint,
  },
  connResultText: {
    fontSize: 13,
    fontWeight: '500',
  },
  modalPrimaryBtn: {
    marginTop: Space.xs,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: Space.md,
    borderTopWidth: Hairline,
    borderTopColor: AdminPalette.separator,
    paddingTop: Space.sm,
  },
  modalSecondaryBtn: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: Space.sm,
  },
  modalSecondaryText: {
    color: AdminPalette.primary,
    fontSize: 14,
    fontWeight: '500',
  },
  modalCloseText: {
    color: AdminPalette.textSecondary,
    fontSize: 14,
    fontWeight: '500',
  },
});
