/**
 * Registrasi Wajah — 5 pose berurutan.
 *
 * Aturan teknis:
 * - takePictureAsync({ quality: 0.8 }), CameraView facing="front"
 * - Saat retake pose gagal: kirim ulang SELURUH 5 foto (foto lama valid + foto baru)
 *   dengan replace=true ke POST /employees/{id}/face
 * - Hapus file sementara setelah upload selesai (expo-file-system)
 */
import { Ionicons } from '@expo/vector-icons';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  Image,
  ActivityIndicator,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useCallback } from 'react';
import { File } from 'expo-file-system';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { deleteFace } from '@/api/employees';
import { Palette, Radii, Shadows } from '@/constants/theme';
import { useFaceCapture, POSES } from '@/features/registration/useFaceCapture';
import { PoseGuide } from '@/features/registration/PoseGuide';
import type { CameraView as CameraViewType } from 'expo-camera';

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

  // Hitung pose mana yang gagal (perlu retake)
  const failedIndices = captures
    .map((c, i) => (c.ok === false ? i : -1))
    .filter((i) => i >= 0);
  const hasFailures = failedIndices.length > 0;
  const allOk = uploadResult?.registered === true;

  // ── Hapus data wajah ────────────────────────────────────────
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

  // ── Handle retake: arahkan ke pose gagal pertama ─────────────
  const handleRetake = useCallback(() => {
    if (failedIndices.length > 0) {
      setActivePose(failedIndices[0]);
    }
  }, [failedIndices, setActivePose]);

  // ── Upload (atau re-upload dengan replace=true) ──────────────
  const handleUpload = useCallback(async () => {
    await uploadAll(employeeId);
    // Invalidate setelah upload berhasil
    queryClient.invalidateQueries({ queryKey: ['employee', employeeId] });
    queryClient.invalidateQueries({ queryKey: ['employees'] });
  }, [uploadAll, employeeId, queryClient]);

  // ── Cleanup file sementara setelah sukses ───────────────────
  const handleDone = useCallback(async () => {
    // Hapus semua file foto sementara dari device (D6, SDK 58)
    for (const cap of captures) {
      if (cap.uri) {
        try { new File(cap.uri).delete(); } catch { /* ignore */ }
      }
    }
    router.back();
  }, [captures]);

  // ── Permission belum diberikan ───────────────────────────────
  if (!permission) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Palette.primary} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <View style={styles.stateCard}>
          <View style={styles.stateIconBadge}>
            <Ionicons name="camera-outline" size={28} color={Palette.primary} />
          </View>
          <Text style={styles.permTitle}>Izin Kamera Diperlukan</Text>
          <Text style={styles.permDesc}>
            Kamera depan dibutuhkan untuk mengambil foto wajah karyawan.
          </Text>
          <TouchableOpacity style={styles.permButton} onPress={requestPermission} activeOpacity={0.85}>
            <Text style={styles.permButtonText}>Izinkan Kamera</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ── Sukses total ─────────────────────────────────────────────
  if (allOk) {
    return (
      <View style={[styles.center, styles.successBg]}>
        <View style={styles.stateCard}>
          <View style={styles.successIconRing}>
            <Ionicons name="checkmark" size={32} color={Palette.success} />
          </View>
          <Text style={styles.successTitle}>Registrasi Wajah Berhasil!</Text>
          <Text style={styles.successSub}>
            {uploadResult.valid_count} dari {POSES.length} foto valid terdaftar.
          </Text>
          <TouchableOpacity style={styles.doneButton} onPress={handleDone} activeOpacity={0.85}>
            <Text style={styles.doneButtonText}>Selesai</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const currentCapture = captures[activePoseIndex];

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.innerWrap}>
        {/* ── Panduan pose ───────────────────────────────── */}
        <View style={styles.guideSection}>
          <Text style={styles.sectionTitle}>Ambil 5 Foto Pose</Text>
          <Text style={styles.sectionSub}>
            Ketuk pose merah untuk mengambil ulang. Pastikan pencahayaan merata,
            tanpa masker atau kacamata gelap, hanya 1 wajah.
          </Text>
          <PoseGuide
            captures={captures}
            activePoseIndex={activePoseIndex}
            onSelectPose={setActivePose}
          />
        </View>

        {/* ── Info pose aktif ────────────────────────────── */}
        <View style={styles.activePoseBar}>
          <Text style={styles.activePoseLabel}>Pose saat ini:</Text>
          <Text style={styles.activePoseName}>{currentCapture.pose}</Text>
          <View style={styles.activePosePill}>
            <Text style={styles.activePoseHint}>
              {activePoseIndex + 1} / {POSES.length}
            </Text>
          </View>
        </View>

        {/* ── Kamera ─────────────────────────────────────── */}
        <View style={styles.cameraBackdrop}>
          <View style={styles.cameraContainer}>
            <CameraView
              ref={cameraRef}
              style={styles.camera}
              facing="front"
            />
            {/* Overlay oval guide */}
            <View style={styles.ovalOverlay} pointerEvents="none" />
          </View>
        </View>

        {/* ── Tombol ambil foto ──────────────────────────── */}
        <TouchableOpacity
          style={styles.captureButton}
          onPress={() => capturePhoto(cameraRef)}
          activeOpacity={0.85}
        >
          <Ionicons name="camera" size={20} color="#FFFFFF" />
          <Text style={styles.captureButtonText}>Ambil Foto</Text>
        </TouchableOpacity>

        {/* ── Thumbnail 5 foto ───────────────────────────── */}
        <View style={styles.thumbnailRow}>
          {captures.map((cap, i) => (
            <TouchableOpacity
              key={cap.pose}
              style={[
                styles.thumbnail,
                i === activePoseIndex && styles.thumbnailActive,
                cap.ok === false && styles.thumbnailFailed,
              ]}
              onPress={() => setActivePose(i)}
              activeOpacity={0.75}
            >
              {cap.uri ? (
                <Image source={{ uri: cap.uri }} style={styles.thumbnailImage} />
              ) : (
                <Ionicons name="person-outline" size={18} color={Palette.textSubtle} />
              )}
            </TouchableOpacity>
          ))}
        </View>

        {/* ── Error upload ───────────────────────────────── */}
        {uploadError ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={18} color={Palette.danger} />
            <Text style={styles.errorText}>{uploadError}</Text>
          </View>
        ) : null}

        {/* ── Hasil upload: ada pose gagal ───────────────── */}
        {uploadResult && hasFailures && (
          <View style={styles.resultBox}>
            <View style={styles.resultHeaderRow}>
              <Ionicons name="warning-outline" size={18} color={Palette.warning} />
              <Text style={styles.resultTitle}>Beberapa foto perlu diulang</Text>
            </View>
            {captures
              .filter((c) => c.ok === false)
              .map((c) => (
                <Text key={c.pose} style={styles.resultItem}>
                  • {c.pose}: {friendlyReason(c.reason ?? '')}
                </Text>
              ))}
            <Text style={styles.resultHint}>
              Ketuk pose merah di atas untuk mengambil ulang, lalu{' '}
              <Text onPress={handleRetake} style={styles.retakeLink}>
                ketuk di sini
              </Text>{' '}
              atau tekan Kirim Ulang.
            </Text>
          </View>
        )}

        {/* ── Tombol Upload / Kirim Ulang ────────────────── */}
        {allCaptured && !allOk && (
          <TouchableOpacity
            style={[styles.uploadButton, isUploading && styles.buttonDisabled]}
            onPress={handleUpload}
            disabled={isUploading}
            activeOpacity={0.85}
          >
            {isUploading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <View style={styles.btnContentRow}>
                <Ionicons
                  name={uploadResult ? 'refresh' : 'cloud-upload-outline'}
                  size={19}
                  color="#FFFFFF"
                />
                <Text style={styles.uploadButtonText}>
                  {uploadResult ? 'Kirim Ulang (5 Foto)' : 'Kirim ke Server'}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        )}

        {/* ── Tombol Hapus Data Wajah ────────────────────── */}
        <TouchableOpacity
          style={[styles.deleteButton, isDeleting && styles.buttonDisabled]}
          onPress={handleDeleteFace}
          disabled={isDeleting}
          activeOpacity={0.8}
        >
          {isDeleting ? (
            <ActivityIndicator color={Palette.danger} />
          ) : (
            <View style={styles.btnContentRow}>
              <Ionicons name="trash-outline" size={18} color={Palette.danger} />
              <Text style={styles.deleteButtonText}>Hapus Data Wajah</Text>
            </View>
          )}
        </TouchableOpacity>

        {/* ── Reset ──────────────────────────────────────── */}
        <TouchableOpacity style={styles.resetLink} onPress={reset}>
          <Text style={styles.resetLinkText}>Mulai Ulang dari Awal</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

function friendlyReason(reason: string): string {
  const map: Record<string, string> = {
    NO_FACE: 'Wajah tidak terdeteksi',
    MULTIPLE_FACES: 'Lebih dari 1 wajah',
    FACE_TOO_SMALL: 'Wajah terlalu kecil',
    IMAGE_BLURRY: 'Gambar buram',
  };
  return map[reason] ?? reason;
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: Palette.canvas },
  content: { padding: 16, paddingBottom: 40 },
  innerWrap: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: Palette.canvas,
  },
  stateCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: Palette.surface,
    borderRadius: Radii.xxl,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Palette.border,
    ...Shadows.elevated,
  },
  stateIconBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Palette.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  // ── Permission ──
  permTitle: { fontSize: 19, fontWeight: '700', color: Palette.textPrimary, marginBottom: 8, textAlign: 'center' },
  permDesc: { fontSize: 14, color: Palette.textMuted, textAlign: 'center', marginBottom: 24, lineHeight: 20 },
  permButton: {
    width: '100%',
    backgroundColor: Palette.primary,
    borderRadius: Radii.md,
    paddingVertical: 14,
    alignItems: 'center',
    ...Shadows.primaryButton,
  },
  permButtonText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  // ── Success ──
  successBg: { backgroundColor: '#EEFDF4' },
  successIconRing: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Palette.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  successTitle: { fontSize: 21, fontWeight: '800', color: Palette.success, marginBottom: 8, textAlign: 'center' },
  successSub: { fontSize: 14, color: Palette.textSecondary, marginBottom: 26, textAlign: 'center' },
  doneButton: {
    width: '100%',
    backgroundColor: Palette.successBright,
    borderRadius: Radii.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  doneButtonText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  // ── Guide ──
  guideSection: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    ...Shadows.card,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: Palette.textPrimary, marginBottom: 4 },
  sectionSub: { fontSize: 12, color: Palette.textMuted, marginBottom: 8, lineHeight: 18 },
  // ── Active pose bar ──
  activePoseBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.primarySoft,
    borderWidth: 1,
    borderColor: Palette.primaryBorder,
    borderRadius: Radii.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 12,
    gap: 8,
  },
  activePoseLabel: { fontSize: 13, color: Palette.textSecondary, fontWeight: '500' },
  activePoseName: { fontSize: 15, fontWeight: '800', color: Palette.primary, flex: 1 },
  activePosePill: {
    backgroundColor: Palette.primary,
    borderRadius: Radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  activePoseHint: { fontSize: 12, color: '#FFFFFF', fontWeight: '700', fontVariant: ['tabular-nums'] },
  // ── Camera ──
  cameraBackdrop: {
    marginTop: 12,
    backgroundColor: Palette.primaryDark,
    borderRadius: Radii.xl,
    padding: 8,
    ...Shadows.elevated,
  },
  cameraContainer: {
    borderRadius: Radii.lg + 4,
    overflow: 'hidden',
    height: 320,
    backgroundColor: '#0B1220',
    position: 'relative',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.45)',
  },
  camera: { flex: 1 },
  ovalOverlay: {
    position: 'absolute',
    top: '10%',
    left: '16%',
    right: '16%',
    bottom: '10%',
    borderRadius: 200,
    borderWidth: 2.5,
    borderColor: 'rgba(255,255,255,0.8)',
    borderStyle: 'dashed',
  },
  // ── Capture button ──
  captureButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Palette.primary,
    marginTop: 14,
    borderRadius: Radii.md,
    paddingVertical: 15,
    alignItems: 'center',
    ...Shadows.primaryButton,
  },
  captureButtonText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  // ── Thumbnails ──
  thumbnailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
    gap: 8,
  },
  thumbnail: {
    flex: 1,
    aspectRatio: 1,
    maxWidth: 64,
    borderRadius: Radii.md,
    borderWidth: 1.5,
    borderColor: Palette.borderStrong,
    overflow: 'hidden',
    backgroundColor: Palette.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  thumbnailActive: { borderColor: Palette.primary, borderWidth: 2.5 },
  thumbnailFailed: { borderColor: Palette.danger, borderWidth: 2.5 },
  thumbnailImage: { width: '100%', height: '100%' },
  // ── Error / Result ──
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Palette.dangerSoft,
    borderColor: Palette.dangerBorder,
    borderWidth: 1,
    borderRadius: Radii.md,
    padding: 12,
    marginTop: 14,
  },
  errorText: { color: Palette.danger, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  resultBox: {
    backgroundColor: Palette.warningSoft,
    borderColor: Palette.warningBorder,
    borderWidth: 1,
    borderRadius: Radii.lg,
    padding: 14,
    marginTop: 14,
  },
  resultHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  resultTitle: { fontWeight: '700', color: Palette.warning },
  resultItem: { color: '#78350F', fontSize: 13, marginBottom: 4 },
  resultHint: { fontSize: 12, color: '#92400E', marginTop: 6, fontStyle: 'italic' },
  // ── Upload button ──
  uploadButton: {
    backgroundColor: Palette.primary,
    marginTop: 16,
    borderRadius: Radii.md,
    paddingVertical: 15,
    alignItems: 'center',
    ...Shadows.primaryButton,
  },
  btnContentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  uploadButtonText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  // ── Delete button ──
  deleteButton: {
    backgroundColor: Palette.dangerSoft,
    borderWidth: 1,
    borderColor: Palette.dangerBorder,
    marginTop: 12,
    borderRadius: Radii.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  deleteButtonText: { color: Palette.danger, fontWeight: '700', fontSize: 15 },
  buttonDisabled: { opacity: 0.6 },
  // ── Reset ──
  resetLink: { alignItems: 'center', marginTop: 16, padding: 8 },
  resetLinkText: { color: Palette.textMuted, fontSize: 13, textDecorationLine: 'underline' },
  retakeLink: { color: Palette.primary, textDecorationLine: 'underline', fontWeight: '700' },
});
