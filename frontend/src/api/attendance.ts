import { apiClient } from './client';
import {
  VERIFY_TIMEOUT_MS,
  createScanRequestId,
} from '../features/attendance/scanDiagnostics';
import type {
  ChallengeRequest,
  ChallengeResponse,
  VerifyResponse,
  TodayAttendance,
} from './types';

export { VERIFY_TIMEOUT_MS, createScanRequestId };

/** Minta challenge dari server sebelum scan. */
export async function requestChallenge(
  data: ChallengeRequest,
  requestId?: string,
): Promise<ChallengeResponse> {
  const headers: Record<string, string> = { Connection: 'close' };
  if (requestId) {
    headers['X-Request-ID'] = requestId;
  }
  const res = await apiClient.post<ChallengeResponse>('/attendance/challenge', data, {
    headers,
  });
  return res.data;
}

/**
 * Kirim video ke server untuk verifikasi liveness + pengenalan wajah.
 * @param challengeId  ID challenge dari requestChallenge()
 * @param videoUri     Path file lokal hasil recordAsync()
 * @param extraFields  Field opsional untuk mode pengujian (dry_run, scenario, dll.)
 * @param requestId    ID korelasi permintaan untuk log BE/FE
 */
export async function verifyAttendance(
  challengeId: string,
  videoUri: string,
  extraFields?: {
    dry_run?: boolean;
    scenario?: string;
    variant?: string;
    lighting?: string;
    distance_cm?: number;
    subject_employee_id?: number;
    note?: string;
  },
  requestId?: string,
): Promise<VerifyResponse> {
  const formData = new FormData();
  formData.append('challenge_id', challengeId);
  formData.append('video', {
    uri: videoUri,
    name: 'clip.mp4',
    type: 'video/mp4',
  } as unknown as Blob);

  if (extraFields) {
    Object.entries(extraFields).forEach(([key, value]) => {
      if (value !== undefined) {
        formData.append(key, String(value));
      }
    });
  }

  const headers: Record<string, string> = {
    'Content-Type': 'multipart/form-data',
    Connection: 'close',
  };
  if (requestId) {
    headers['X-Request-ID'] = requestId;
  }

  const res = await apiClient.post<VerifyResponse>('/attendance/verify', formData, {
    headers,
    timeout: VERIFY_TIMEOUT_MS,
  });
  return res.data;
}

/** Status absensi hari ini untuk seluruh karyawan aktif (kiosk). */
export async function getTodayAttendance(): Promise<TodayAttendance[]> {
  const res = await apiClient.get<TodayAttendance[]>('/attendance/today');
  return res.data;
}
