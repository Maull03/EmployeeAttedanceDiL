import type { CameraStatus } from '@/features/camera/useWorkstationCamera';

export const KIOSK_REASON_MESSAGES: Record<string, string> = {
  LIVENESS_FAILED:
    'Deteksi keaktifan gagal. Pastikan wajah Anda terlihat jelas dan ikuti petunjuk gerakan.',
  FACE_NOT_REGISTERED:
    'Wajah belum terdaftar. Hubungi administrator untuk mendaftarkan wajah Anda.',
  NO_FACE:
    'Wajah tidak terdeteksi. Pastikan wajah Anda berada di dalam bingkai kamera.',
  MULTIPLE_FACES:
    'Terdeteksi lebih dari satu wajah. Pastikan hanya ada satu orang di depan kamera.',
  FACE_INCONSISTENT:
    'Wajah tidak konsisten antar frame. Jaga posisi wajah tetap stabil.',
  CHALLENGE_EXPIRED:
    'Sesi verifikasi telah kedaluwarsa. Silakan mulai ulang proses absensi.',
  VIDEO_INVALID:
    'Video tidak valid atau tidak dapat diproses. Silakan coba lagi.',
  ALREADY_CHECKED_IN:
    'Anda sudah melakukan absen masuk hari ini.',
  ALREADY_CHECKED_OUT:
    'Anda sudah melakukan absen keluar hari ini.',
  NOT_CHECKED_IN:
    'Anda belum melakukan absen masuk. Lakukan absen masuk terlebih dahulu.',
  DEFAULT: 'Verifikasi gagal. Silakan ulangi.',
};

export function resolveVerifyReasonMessage(
  reason: string | null | undefined,
  fallbackMessage?: string | null,
): string {
  if (reason && Object.prototype.hasOwnProperty.call(KIOSK_REASON_MESSAGES, reason)) {
    return KIOSK_REASON_MESSAGES[reason];
  }
  const trimmed = fallbackMessage?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : KIOSK_REASON_MESSAGES.DEFAULT;
}

export const CAMERA_STATUS_META: Record<
  CameraStatus,
  { label: string; dotColor: string; errorTitle?: string }
> = {
  idle: {
    label: 'Menunggu',
    dotColor: '#94A3B8',
  },
  prompt_needed: {
    label: 'Perlu Izin Kamera',
    dotColor: '#F59E0B',
  },
  connecting: {
    label: 'Menghubungkan…',
    dotColor: '#38BDF8',
  },
  ready: {
    label: 'Kamera Siap',
    dotColor: '#22C55E',
  },
  recording: {
    label: 'Merekam',
    dotColor: '#EF4444',
  },
  disconnected: {
    label: 'Terputus',
    dotColor: '#EF4444',
    errorTitle: 'Kamera Terputus',
  },
  permission_denied: {
    label: 'Izin Ditolak',
    dotColor: '#EF4444',
    errorTitle: 'Izin Kamera Ditolak',
  },
  busy: {
    label: 'Kamera Sibuk',
    dotColor: '#F59E0B',
    errorTitle: 'Kamera Sedang Digunakan',
  },
  unavailable: {
    label: 'Tidak Tersedia',
    dotColor: '#EF4444',
    errorTitle: 'Kamera Tidak Tersedia',
  },
};
