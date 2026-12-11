import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  Image,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useCallback } from 'react';
import { File } from 'expo-file-system';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { deleteFace } from '@/api/employees';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Icon } from '@/components/Icon';
import { Loading } from '@/components/Loading';
import {
  AdminPalette,
  KioskPalette,
  Radius,
  SemanticPalette,
  Space,
  Typography,
} from '@/constants/theme';
import { useFaceCapture, POSES } from '@/features/registration/useFaceCapture';
import { PoseGuide } from '@/features/registration/PoseGuide';
import type { CameraView as CameraViewType } from 'expo-camera';

const POSE_INSTRUCTIONS: Record<string, string> = {
  Depan: 'Hadap lurus ke kamera dengan ekspresi netral',
  'Sedikit ke kiri': 'Tolehkan kepala sedikit ke arah kiri (±15°)',
  'Sedikit ke kanan': 'Tolehkan kepala sedikit ke arah kanan (±15°)',
  'Sedikit ke atas': 'Angkat dagu sedikit menghadap ke atas',
  'Sedikit ke bawah': 'Tundukkan dagu sedikit menghadap ke bawah',
};

function friendlyReason(reason: string): string {
  const map: Record<string, string> = {
    NO_FACE: 'Wajah tidak terdeteksi',
    MULTIPLE_FACES: 'Lebih dari 1 wajah di frame',
    FACE_TOO_SMALL: 'Jarak wajah terlalu jauh',
    IMAGE_BLURRY: 'Gambar kurang tajam / buram',
  };
  return map[reason] ?? reason;
}

export default function RegisterFaceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const employeeId = Number(id);
  const queryClient = useQueryClient();

  const cameraRef = useRef<CameraViewType | null>(null);
  const [permission, requestPermission] = useCameraPermissions();

  const {
    captures,
    activePoseIndex,
    isUploading,
    uploadResult,
    uploadError,
    capturePhoto,
    setActivePose,
    uploadAll,
    reset,
    allCaptured,
  } = useFaceCapture();

  const failedIndices = captures
    .map((c, i) => (c.ok === false ? i : -1))
    .filter((i) => i >= 0);
  const hasFailures = failedIndices.length > 0;
  const allOk = uploadResult?.registered === true;
  const capturedCount = captures.filter((c) => c.uri !== null).length;

  const { mutate: doDeleteFace, isPending: isDeleting } = useMutation({
    mutationFn: () => deleteFace(employeeId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employee', employeeId] });
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      Alert.alert('Berhasil', 'Data wajah berhasil dihapus.');
      router.back();
    },
    onError: () => {
      Alert.alert('Error', 'Gagal menghapus data wajah.');
    },
  });

  const handleDeleteFace = useCallback(() => {
    Alert.alert(
      'Hapus Data Wajah',
      'Semua data wajah karyawan ini akan dihapus permanen. Lanjutkan?',
      [
        { text: 'Batal', style: 'cancel' },
        { text: 'Hapus', style: 'destructive', onPress: () => doDeleteFace() },
      ],
    );
  }, [doDeleteFace]);

  const handleRetake = useCallback(() => {
    if (failedIndices.length > 0) {
      setActivePose(failedIndices[0]);
    }
  }, [failedIndices, setActivePose]);

  const handleUpload = useCallback(async () => {
    await uploadAll(employeeId);
    queryClient.invalidateQueries({ queryKey: ['employee', employeeId] });
    queryClient.invalidateQueries({ queryKey: ['employees'] });
  }, [uploadAll, employeeId, queryClient]);

  const handleDone = useCallback(async () => {
    for (const cap of captures) {
      if (cap.uri) {
        try {
          new File(cap.uri).delete();
        } catch {
          /* ignore */
        }
      }
    }
    router.back();
  }, [captures]);

  if (!permission) {
    return <Loading text="Memeriksa izin kamera…" />;
  }

  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <Card style={styles.permCard}>
          <View style={styles.permIcon}>
            <Icon name="camera" size={24} color={AdminPalette.primary} />
          </View>
          <Text style={styles.permTitle}>Izin Kamera Diperlukan</Text>
          <Text style={styles.permDesc}>
            Kamera depan dibutuhkan untuk mengambil 5 sampel pose wajah karyawan.
          </Text>
          <Button title="Izinkan Kamera" onPress={requestPermission} />
        </Card>
      </View>
    );
  }

  if (allOk && uploadResult) {
    return (
      <View style={styles.center}>
        <Card style={styles.successCard}>
          <View style={styles.successIcon}>
            <Icon name="check" size={28} color={SemanticPalette.success} />
          </View>
          <Text style={styles.successTitle}>Registrasi Wajah Berhasil</Text>
          <Text style={styles.successSub}>
            {uploadResult.valid_count} dari {POSES.length} sampel pose tervalidasi dan tersimpan.
          </Text>
          <Button title="Selesai" onPress={handleDone} style={styles.doneButton} />
        </Card>
      </View>
    );
  }

  const currentCapture = captures[activePoseIndex];
  const progressPct = Math.round((capturedCount / POSES.length) * 100);

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {/* Step progress & pose matrix */}
      <Card style={styles.guideCard}>
        <View style={styles.progressHeader}>
          <Text style={Typography.sectionLabel}>
            Langkah {activePoseIndex + 1} dari {POSES.length}
          </Text>
          <Text style={[styles.progressCount, Typography.tabular]}>
            {capturedCount}/{POSES.length} foto terambil
          </Text>
        </View>

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
        </View>

        <PoseGuide
          captures={captures}
          activePoseIndex={activePoseIndex}
          onSelectPose={setActivePose}
        />
      </Card>

      {/* Active pose instruction */}
      <Card variant="muted" style={styles.instructionCard}>
        <Text style={styles.activePoseTitle}>{currentCapture.pose}</Text>
        <Text style={styles.activePoseDesc}>
          {POSE_INSTRUCTIONS[currentCapture.pose] ?? 'Posisikan wajah di dalam bingkai'}
        </Text>
      </Card>

      {/* Camera preview */}
      <View style={styles.cameraContainer}>
        <CameraView ref={cameraRef} style={styles.camera} facing="front" />
        <View style={styles.ovalOverlay} pointerEvents="none" />
      </View>

      <Button
        title={`Ambil Foto: ${currentCapture.pose}`}
        icon="camera"
        onPress={() => capturePhoto(cameraRef)}
        style={styles.captureButton}
      />

      {/* Captured thumbnails */}
      <View style={styles.thumbnailRow}>
        {captures.map((cap, i) => (
          <TouchableOpacity
            key={cap.pose}
            style={[
              styles.thumbnail,
              i === activePoseIndex && styles.thumbnailActive,
              cap.ok === true && styles.thumbnailPassed,
              cap.ok === false && styles.thumbnailFailed,
            ]}
            onPress={() => setActivePose(i)}
            activeOpacity={0.75}
          >
            {cap.uri ? (
              <Image source={{ uri: cap.uri }} style={styles.thumbnailImage} />
            ) : (
              <Text style={[styles.thumbnailStep, Typography.tabular]}>{i + 1}</Text>
            )}
          </TouchableOpacity>
        ))}
      </View>

      {uploadError ? (
        <View style={styles.errorBox}>
          <Icon name="alert" size={16} color={SemanticPalette.danger} />
          <Text style={styles.errorText}>{uploadError}</Text>
        </View>
      ) : null}

      {uploadResult && hasFailures ? (
        <View style={styles.resultBox}>
          <Text style={styles.resultTitle}>Validasi Server: Perlu Foto Ulang</Text>
          {captures
            .filter((c) => c.ok === false)
            .map((c) => (
              <Text key={c.pose} style={styles.resultItem}>
                • {c.pose}: {friendlyReason(c.reason ?? '')}
              </Text>
            ))}
          <TouchableOpacity onPress={handleRetake} style={styles.retakeBtn}>
            <Text style={styles.retakeLink}>Arahkan ke pose yang gagal</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {allCaptured && !allOk ? (
        <Button
          title={uploadResult ? 'Kirim Ulang (5 Foto)' : 'Kirim & Validasi ke Server'}
          variant="accent"
          onPress={handleUpload}
          loading={isUploading}
        />
      ) : null}

      <View style={styles.secondaryActions}>
        <Button
          title="Hapus Data Wajah"
          icon="trash"
          variant="secondary"
          onPress={handleDeleteFace}
          loading={isDeleting}
          style={styles.deleteButton}
        />
        <TouchableOpacity style={styles.resetLink} onPress={reset}>
          <Text style={styles.resetLinkText}>Ulangi semua pengambilan foto</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: AdminPalette.background,
  },
  content: {
    padding: Space.lg,
    paddingBottom: Space.xxl,
    gap: Space.md,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Space.lg,
    backgroundColor: AdminPalette.background,
  },
  permCard: {
    width: '100%',
    alignItems: 'center',
    gap: Space.md,
    padding: Space.xl,
  },
  permIcon: {
    width: 48,
    height: 48,
    borderRadius: Radius.md,
    backgroundColor: AdminPalette.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: AdminPalette.text,
    textAlign: 'center',
  },
  permDesc: {
    fontSize: 14,
    color: AdminPalette.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  successCard: {
    width: '100%',
    alignItems: 'center',
    gap: Space.md,
    padding: Space.xl,
  },
  successIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: SemanticPalette.successTint,
    borderWidth: 1,
    borderColor: SemanticPalette.successBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: SemanticPalette.success,
    textAlign: 'center',
  },
  successSub: {
    fontSize: 14,
    color: AdminPalette.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  doneButton: {
    width: '100%',
    marginTop: Space.sm,
  },
  guideCard: {
    gap: Space.sm,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressCount: {
    fontSize: 12,
    fontWeight: '600',
    color: AdminPalette.accent,
  },
  progressTrack: {
    height: 5,
    backgroundColor: AdminPalette.surfaceMuted,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: AdminPalette.accent,
    borderRadius: 3,
  },
  instructionCard: {
    paddingVertical: Space.md,
    gap: 2,
  },
  activePoseTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: AdminPalette.primary,
  },
  activePoseDesc: {
    fontSize: 13,
    color: AdminPalette.textSecondary,
  },
  cameraContainer: {
    borderRadius: Radius.lg,
    overflow: 'hidden',
    height: 310,
    backgroundColor: KioskPalette.background,
    borderWidth: 1,
    borderColor: AdminPalette.borderStrong,
    position: 'relative',
  },
  camera: {
    flex: 1,
  },
  ovalOverlay: {
    position: 'absolute',
    top: '12%',
    left: '20%',
    right: '20%',
    bottom: '12%',
    borderRadius: 200,
    borderWidth: 2,
    borderColor: 'rgba(106, 196, 183, 0.7)',
    borderStyle: 'dashed',
  },
  captureButton: {
    marginTop: Space.xs,
  },
  thumbnailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  thumbnail: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: Radius.sm,
    borderWidth: 1.5,
    borderColor: AdminPalette.borderStrong,
    overflow: 'hidden',
    backgroundColor: AdminPalette.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  thumbnailActive: {
    borderColor: AdminPalette.primary,
    borderWidth: 2,
  },
  thumbnailPassed: {
    borderColor: SemanticPalette.success,
  },
  thumbnailFailed: {
    borderColor: SemanticPalette.danger,
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  thumbnailStep: {
    fontSize: 13,
    fontWeight: '600',
    color: AdminPalette.textMuted,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    backgroundColor: SemanticPalette.dangerTint,
    borderColor: SemanticPalette.dangerBorder,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Space.md,
  },
  errorText: {
    flex: 1,
    color: SemanticPalette.danger,
    fontSize: 13,
  },
  resultBox: {
    backgroundColor: SemanticPalette.warningTint,
    borderColor: SemanticPalette.warningBorder,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Space.md,
    gap: 4,
  },
  resultTitle: {
    fontWeight: '700',
    color: SemanticPalette.warning,
    fontSize: 13,
    marginBottom: 4,
  },
  resultItem: {
    color: AdminPalette.text,
    fontSize: 13,
  },
  retakeBtn: {
    marginTop: Space.xs,
    minHeight: 36,
    justifyContent: 'center',
  },
  retakeLink: {
    color: AdminPalette.primary,
    fontWeight: '600',
    fontSize: 13,
  },
  secondaryActions: {
    marginTop: Space.sm,
    gap: Space.sm,
  },
  deleteButton: {
    borderColor: SemanticPalette.dangerBorder,
  },
  resetLink: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetLinkText: {
    color: AdminPalette.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
});
