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
  Hairline,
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
        subtitle="Server backend & akun admin"
      />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.sectionTitle}>Koneksi Server</Text>
        <Card style={styles.sectionCard}>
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
            activeOpacity={0.7}
          >
            <Text style={styles.resetLinkText}>Kembalikan ke Default (.env)</Text>
          </TouchableOpacity>

          {healthData ? (
            <View style={styles.healthOk}>
              <View style={styles.healthHeader}>
                <Text style={styles.healthOkTitle}>Server Terhubung</Text>
                <Badge label={healthData.status.toUpperCase()} tone="success" />
              </View>
              <Text style={styles.healthRow}>
                YOLOv8: {healthData.models.yolo ? 'Aktif' : 'Off'} · Landmarker:{' '}
                {healthData.models.landmarks ? 'Aktif' : 'Off'} · FaceNet:{' '}
                {healthData.models.facenet ? 'Aktif' : 'Off'}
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

        <Text style={styles.sectionTitle}>Akun</Text>
        <View style={styles.groupedSection}>
          <View style={styles.groupedRow}>
            <Text style={styles.accountLabel}>Username Admin</Text>
            <Text style={styles.accountValue}>{username || '-'}</Text>
          </View>
          <View style={styles.insetDivider} />
          <TouchableOpacity
            style={styles.logoutRow}
            onPress={handleLogout}
            activeOpacity={0.7}
          >
            <Text style={styles.logoutText}>Keluar dari Sesi Admin</Text>
          </TouchableOpacity>
        </View>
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
    gap: Space.sm,
    paddingBottom: Space.xxl,
  },
  sectionTitle: {
    ...Typography.sectionHeader,
    marginTop: Space.xs,
    marginBottom: 2,
  },
  sectionCard: {
    borderRadius: Radius.lg,
    gap: Space.sm,
    marginBottom: Space.md,
  },
  actionGroup: {
    gap: Space.sm + 2,
    marginTop: Space.xs,
  },
  resetLink: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetLinkText: {
    color: AdminPalette.primary,
    fontSize: 14,
    fontWeight: '500',
  },
  healthOk: {
    backgroundColor: SemanticPalette.successTint,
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
    fontWeight: '600',
    color: SemanticPalette.successText,
    fontSize: 14,
  },
  healthRow: {
    fontSize: 13,
    color: AdminPalette.text,
  },
  healthFail: {
    backgroundColor: SemanticPalette.dangerTint,
    borderRadius: Radius.md,
    padding: Space.md,
  },
  healthFailText: {
    color: SemanticPalette.dangerText,
    fontSize: 13,
  },
  groupedSection: {
    backgroundColor: AdminPalette.surface,
    borderRadius: Radius.lg,
    overflow: 'hidden',
  },
  groupedRow: {
    minHeight: 50,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Space.lg,
  },
  insetDivider: {
    height: Hairline,
    backgroundColor: AdminPalette.separator,
    marginLeft: Space.lg,
  },
  accountLabel: {
    fontSize: 15,
    color: AdminPalette.text,
  },
  accountValue: {
    fontSize: 15,
    fontWeight: '500',
    color: AdminPalette.textSecondary,
  },
  logoutRow: {
    minHeight: 50,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Space.lg,
  },
  logoutText: {
    color: SemanticPalette.dangerText,
    fontSize: 15,
    fontWeight: '600',
  },
});
