import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ScrollView,
  StatusBar,
} from 'react-native';
import { useState } from 'react';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';

import { getHealth } from '@/api/health';
import type { HealthResponse } from '@/api/types';
import { Badge } from '@/components/Badge';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { ScreenHeader } from '@/components/ScreenHeader';
import { TextField } from '@/components/TextField';
import {
  AdminPalette,
  Radius,
  SemanticPalette,
  Space,
  Typography,
} from '@/constants/theme';
import { getErrorMessage } from '@/lib/errors';
import { useAuthStore } from '@/store/auth';
import { useSettingsStore } from '@/store/settings';

export default function SettingsScreen() {
  const queryClient = useQueryClient();
  const username = useAuthStore((s) => s.username);
  const clearToken = useAuthStore((s) => s.clearToken);
  const { baseUrl, deviceKey, setBaseUrl, setDeviceKey, resetSettings } =
    useSettingsStore();

  const [urlInput, setUrlInput] = useState(baseUrl);
  const [keyInput, setKeyInput] = useState(deviceKey);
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
      Alert.alert('Tersimpan', 'Pengaturan koneksi berhasil diperbarui.');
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
    Alert.alert('Keluar Sesi Admin', 'Apakah Anda yakin ingin keluar dari panel admin?', [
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
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />

      <ScreenHeader
        title="Pengaturan"
        subtitle="Konfigurasi server backend & sesi admin"
      />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card style={styles.sectionCard}>
          <Text style={Typography.sectionLabel}>Koneksi Backend API</Text>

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
            label="Device Key (X-Device-Key)"
            value={keyInput}
            onChangeText={setKeyInput}
            placeholder="device-key"
            autoCapitalize="none"
            autoCorrect={false}
          />

          <View style={styles.actionGroup}>
            <Button
              title="Simpan Pengaturan"
              onPress={handleSave}
              loading={isSaving}
            />
            <Button
              title="Tes Koneksi Server"
              variant="secondary"
              icon="refresh"
              onPress={handleTestConnection}
              loading={isTesting}
            />
          </View>

          <TouchableOpacity
            style={styles.resetLink}
            onPress={handleReset}
            activeOpacity={0.75}
          >
            <Text style={styles.resetLinkText}>Kembalikan URL & Key ke Default (.env)</Text>
          </TouchableOpacity>

          {healthData ? (
            <View style={styles.healthOk}>
              <View style={styles.healthHeader}>
                <Text style={styles.healthOkTitle}>Server Terhubung</Text>
                <Badge label={healthData.status.toUpperCase()} tone="success" />
              </View>
              <Text style={styles.healthRow}>
                YOLOv8: {healthData.models.yolo ? 'Aktif' : 'Nonaktif'} · Landmarker:{' '}
                {healthData.models.landmarks ? 'Aktif' : 'Nonaktif'} · FaceNet:{' '}
                {healthData.models.facenet ? 'Aktif' : 'Nonaktif'}
              </Text>
              <Text style={[styles.healthRow, Typography.tabular]}>
                Karyawan wajah terdaftar: {healthData.registered_employees}
              </Text>
            </View>
          ) : healthError ? (
            <View style={styles.healthFail}>
              <Text style={styles.healthFailText}>{healthError}</Text>
            </View>
          ) : null}
        </Card>

        <Card style={styles.sectionCard}>
          <Text style={Typography.sectionLabel}>Akun Admin</Text>
          <View style={styles.accountRow}>
            <Text style={styles.accountLabel}>Username Aktif</Text>
            <Text style={styles.accountValue}>{username || '-'}</Text>
          </View>
          <Button
            title="Keluar (Logout)"
            variant="danger"
            onPress={handleLogout}
          />
        </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: AdminPalette.background,
  },
  content: {
    padding: Space.lg,
    gap: Space.md,
    paddingBottom: Space.xxl,
  },
  sectionCard: {
    gap: Space.md,
  },
  actionGroup: {
    gap: Space.sm + 2,
  },
  resetLink: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetLinkText: {
    color: AdminPalette.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  healthOk: {
    backgroundColor: SemanticPalette.successTint,
    borderColor: SemanticPalette.successBorder,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Space.md,
    gap: 4,
  },
  healthHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  healthOkTitle: {
    fontWeight: '700',
    color: SemanticPalette.success,
    fontSize: 14,
  },
  healthRow: {
    fontSize: 12,
    color: AdminPalette.text,
  },
  healthFail: {
    backgroundColor: SemanticPalette.dangerTint,
    borderColor: SemanticPalette.dangerBorder,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Space.md,
  },
  healthFailText: {
    color: SemanticPalette.danger,
    fontSize: 13,
  },
  accountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Space.xs,
    borderTopWidth: 1,
    borderTopColor: AdminPalette.border,
  },
  accountLabel: {
    fontSize: 14,
    color: AdminPalette.textSecondary,
  },
  accountValue: {
    fontSize: 14,
    fontWeight: '700',
    color: AdminPalette.text,
  },
});
