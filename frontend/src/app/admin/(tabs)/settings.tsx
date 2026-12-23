import { Ionicons } from '@expo/vector-icons';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  ScrollView,
  StatusBar,
} from 'react-native';
import { useState } from 'react';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';

import { getHealth } from '@/api/health';
import { Palette, Radii, Shadows } from '@/constants/theme';
import { getErrorMessage } from '@/lib/errors';
import { useAuthStore } from '@/store/auth';
import { useSettingsStore } from '@/store/settings';
import type { HealthResponse } from '@/api/types';

export default function SettingsScreen() {
  const queryClient = useQueryClient();
  const username = useAuthStore((s) => s.username);
  const clearToken = useAuthStore((s) => s.clearToken);
  const { baseUrl, deviceKey, setBaseUrl, setDeviceKey, resetSettings } =
    useSettingsStore();

  const [urlInput, setUrlInput] = useState(baseUrl);
  const [keyInput, setKeyInput] = useState(deviceKey);
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [healthData, setHealthData] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  const handleSave = async () => {
    const cleanUrl = urlInput.trim();
    const cleanKey = keyInput.trim();
    if (!cleanUrl || !cleanKey) {
      Alert.alert('Validasi', 'URL Server dan Device Key wajib diisi.');
      return;
    }
    setIsSaving(true);
    try {
      await setBaseUrl(cleanUrl);
      await setDeviceKey(cleanKey);
      queryClient.invalidateQueries({ queryKey: ['health'] });
      queryClient.invalidateQueries({ queryKey: ['today-attendance'] });
      Alert.alert('Tersimpan', 'Pengaturan berhasil disimpan.');
    } catch {
      Alert.alert('Error', 'Gagal menyimpan pengaturan.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    setHealthData(null);
    setHealthError(null);
    try {
      const data = await getHealth();
      setHealthData(data);
    } catch (err: unknown) {
      setHealthError(`Gagal (${baseUrl}): ${getErrorMessage(err)}`);
    } finally {
      setIsTesting(false);
    }
  };

  const handleReset = async () => {
    await resetSettings();
    const latest = useSettingsStore.getState();
    setUrlInput(latest.baseUrl);
    setKeyInput(latest.deviceKey);
    queryClient.invalidateQueries({ queryKey: ['health'] });
    queryClient.invalidateQueries({ queryKey: ['today-attendance'] });
    Alert.alert('Direset', 'Pengaturan dikembalikan ke default (.env).');
  };

  const handleLogout = () => {
    Alert.alert('Logout', 'Apakah Anda yakin ingin keluar?', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Keluar',
        style: 'destructive',
        onPress: async () => {
          await clearToken();
          router.replace('/admin/login');
        },
      },
    ]);
  };

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" />

      <View style={styles.header}>
        <View style={styles.headerInner}>
          <Text style={styles.screenTitle}>Pengaturan</Text>
          <Text style={styles.headerSub}>Konfigurasi server & akun</Text>
        </View>
      </View>

      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <View style={styles.innerWrap}>
          {/* Server Settings */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionIcon}>
                <Ionicons name="server-outline" size={17} color={Palette.primary} />
              </View>
              <Text style={styles.sectionTitle}>Koneksi Server</Text>
            </View>

            <Text style={styles.label}>URL Server</Text>
            <TextInput
              style={[styles.input, focusedField === 'url' && styles.inputFocused]}
              value={urlInput}
              onChangeText={setUrlInput}
              onFocus={() => setFocusedField('url')}
              onBlur={() => setFocusedField(null)}
              placeholder="http://192.168.1.10:8000/api/v1"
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

            <TouchableOpacity
              style={[styles.button, isSaving && styles.buttonDisabled]}
              onPress={handleSave}
              disabled={isSaving}
              activeOpacity={0.85}
            >
              {isSaving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.buttonText}>Simpan</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.outlineButton, isTesting && styles.buttonDisabled]}
              onPress={handleTestConnection}
              disabled={isTesting}
              activeOpacity={0.8}
            >
              {isTesting ? (
                <ActivityIndicator color={Palette.primary} />
              ) : (
                <Text style={styles.outlineButtonText}>Tes Koneksi</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.resetLink}
              onPress={handleReset}
              activeOpacity={0.75}
            >
              <Text style={styles.resetLinkText}>Reset URL & Key ke Default (.env)</Text>
            </TouchableOpacity>

            {/* Health result */}
            {healthData ? (
              <View style={styles.healthBox}>
                <View style={styles.healthHeaderRow}>
                  <Ionicons name="checkmark-circle" size={17} color={Palette.success} />
                  <Text style={styles.healthTitle}>Server OK</Text>
                </View>
                <Text style={styles.healthRow}>Status: {healthData.status}</Text>
                <Text style={styles.healthRow}>
                  YOLO: {healthData.models.yolo ? 'Aktif' : 'Nonaktif'} · Landmark: {healthData.models.landmarks ? 'Aktif' : 'Nonaktif'} · FaceNet: {healthData.models.facenet ? 'Aktif' : 'Nonaktif'}
                </Text>
                <Text style={styles.healthRow}>
                  Karyawan terdaftar: {healthData.registered_employees}
                </Text>
              </View>
            ) : healthError ? (
              <View style={[styles.healthBox, styles.healthError]}>
                <View style={styles.healthHeaderRow}>
                  <Ionicons name="close-circle" size={17} color={Palette.danger} />
                  <Text style={styles.healthErrorText}>{healthError}</Text>
                </View>
              </View>
            ) : null}
          </View>

          {/* Account Info */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionIcon}>
                <Ionicons name="person-circle-outline" size={18} color={Palette.primary} />
              </View>
              <Text style={styles.sectionTitle}>Akun Admin</Text>
            </View>

            <View style={styles.accountRow}>
              <Text style={styles.accountLabel}>Username</Text>
              <View style={styles.accountBadge}>
                <Text style={styles.accountValue}>{username ?? '-'}</Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.logoutButton}
              onPress={handleLogout}
              activeOpacity={0.8}
            >
              <Ionicons name="log-out-outline" size={18} color={Palette.danger} />
              <Text style={styles.logoutText}>Logout</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Palette.canvas },
  header: {
    backgroundColor: Palette.surface,
    paddingHorizontal: 16,
    paddingTop: 52,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
  },
  headerInner: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: Palette.textPrimary,
    letterSpacing: -0.3,
  },
  headerSub: {
    fontSize: 12,
    fontWeight: '500',
    color: Palette.textMuted,
    marginTop: 2,
  },
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 112 },
  innerWrap: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
  },
  section: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.xl,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    ...Shadows.card,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
  },
  sectionIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: Palette.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  label: { fontSize: 13, fontWeight: '600', color: Palette.textSecondary, marginBottom: 6 },
  labelGap: { marginTop: 14 },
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
  button: {
    backgroundColor: Palette.primary,
    borderRadius: Radii.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 18,
    ...Shadows.primaryButton,
  },
  buttonText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  buttonDisabled: { opacity: 0.6 },
  outlineButton: {
    backgroundColor: Palette.primarySoft,
    borderWidth: 1,
    borderColor: Palette.primaryBorder,
    borderRadius: Radii.md,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 10,
  },
  outlineButtonText: { color: Palette.primary, fontWeight: '700', fontSize: 15 },
  resetLink: { marginTop: 14, alignItems: 'center', paddingVertical: 6 },
  resetLinkText: { color: Palette.textMuted, fontSize: 13, textDecorationLine: 'underline' },
  healthBox: {
    backgroundColor: Palette.successSoft,
    borderWidth: 1,
    borderColor: Palette.successBorder,
    borderRadius: Radii.md,
    padding: 12,
    marginTop: 12,
    gap: 4,
  },
  healthHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  healthError: {
    backgroundColor: Palette.dangerSoft,
    borderColor: Palette.dangerBorder,
  },
  healthTitle: { fontWeight: '700', color: Palette.success, fontSize: 14 },
  healthRow: { fontSize: 13, color: Palette.textSecondary },
  healthErrorText: { color: Palette.danger, fontSize: 13, fontWeight: '600', flex: 1 },
  accountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  accountLabel: { fontSize: 14, color: Palette.textMuted, fontWeight: '500' },
  accountBadge: {
    backgroundColor: Palette.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  accountValue: { fontSize: 13, fontWeight: '700', color: Palette.primary },
  logoutButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: Palette.dangerSoft,
    borderWidth: 1,
    borderColor: Palette.dangerBorder,
    borderRadius: Radii.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  logoutText: { color: Palette.danger, fontWeight: '700', fontSize: 15 },
});
