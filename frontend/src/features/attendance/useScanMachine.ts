/**
 * useScanMachine — state machine untuk alur absensi.
 *
 * State: idle → requestingChallenge → preparing → recording → uploading → result → idle
 *
 * Aturan teknis:
 * - videoQuality '480p', mute: true (tidak butuh izin mikrofon)
 * - File video sementara dihapus setelah diunggah (expo-file-system)
 * - CHALLENGE_EXPIRED → kembali ke idle untuk mulai ulang
 */
import { useCallback, useRef, useState } from 'react';
import { File } from 'expo-file-system';
import type { CameraView } from 'expo-camera';

import {
  requestChallenge,
  verifyAttendance,
} from '@/api/attendance';
import {
  VERIFY_TIMEOUT_MS,
  createScanRequestId,
  formatVerifyError,
} from '@/features/attendance/scanDiagnostics';
import type {
  ChallengeResponse,
  VerifyResponse,
  AttendanceReason,
} from '@/api/types';
import { REASON_MESSAGES } from '@/constants/messages';
import { useTestModeStore } from '@/store/testMode';
export type ScanState =
  | 'idle'
  | 'requestingChallenge'
  | 'preparing'
  | 'recording'
  | 'uploading'
  | 'result';

export type AttendanceType = 'check_in' | 'check_out';

interface ScanMachineState {
  state: ScanState;
  attendanceTypeOverride: AttendanceType | null;
  challenge: ChallengeResponse | null;
  verifyResult: VerifyResponse | null;
  errorMessage: string | null;
  countdown: number;
}

interface UseScanMachineReturn extends Omit<ScanMachineState, 'attendanceTypeOverride'> {
  attendanceType: AttendanceType;
  /** Mulai proses scan: minta challenge */
  start: (cameraRef: React.RefObject<CameraView | null>, type?: AttendanceType) => void;
  /** Toggle tipe absensi (check_in / check_out) */
  toggleType: () => void;
  /** Batalkan proses dan kembali ke idle */
  cancel: () => void;
  /** Reset ke idle setelah hasil tampil */
  backToIdle: () => void;
  /** Ref untuk countdown recording */
  recordingCountdown: number;
}

export function useScanMachine(attendanceType: AttendanceType = 'check_in'): UseScanMachineReturn {
  const [state, setState] = useState<ScanMachineState>({
    state: 'idle',
    attendanceTypeOverride: null,
    challenge: null,
    verifyResult: null,
    errorMessage: null,
    countdown: 3,
  });

  const recordingCountdownRef = useRef(0);
  const [recordingCountdown, setRecordingCountdown] = useState(0);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const videoUriRef = useRef<string | null>(null);
  const activeCameraRef = useRef<CameraView | null>(null);
  const cancelledRef = useRef(false);
  const inFlightRef = useRef(false);

  const currentAttendanceType = state.attendanceTypeOverride ?? attendanceType;

  const clearCountdown = useCallback(() => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
  }, []);

  const reset = useCallback(
    (partial?: Partial<ScanMachineState>) => {
      clearCountdown();
      inFlightRef.current = false;
      setState((prev) => ({
        ...prev,
        state: 'idle',
        challenge: null,
        verifyResult: null,
        errorMessage: null,
        countdown: 3,
        ...partial,
      }));
    },
    [clearCountdown],
  );

  const toggleType = useCallback(() => {
    setState((prev) => {
      const active = prev.attendanceTypeOverride ?? attendanceType;
      return {
        ...prev,
        attendanceTypeOverride: active === 'check_in' ? 'check_out' : 'check_in',
      };
    });
  }, [attendanceType]);

  const cancel = useCallback(() => {
    cancelledRef.current = true;
    inFlightRef.current = false;
    try {
      activeCameraRef.current?.stopRecording();
    } catch {
      /* ignore */
    }
    // Hapus video sementara jika ada (SDK 58: new File(uri).delete())
    if (videoUriRef.current) {
      try { new File(videoUriRef.current).delete(); } catch { /* ignore */ }
      videoUriRef.current = null;
    }
    reset();
  }, [reset]);

  const backToIdle = useCallback(() => {
    cancelledRef.current = true;
    inFlightRef.current = false;
    if (videoUriRef.current) {
      try { new File(videoUriRef.current).delete(); } catch { /* ignore */ }
      videoUriRef.current = null;
    }
    reset();
  }, [reset]);

  const start = useCallback(
    (cameraRef: React.RefObject<CameraView | null>, typeOverride?: AttendanceType) => {
      if (inFlightRef.current) {
        return;
      }
      inFlightRef.current = true;
      cancelledRef.current = false;
      activeCameraRef.current = cameraRef.current;
      const reqId = createScanRequestId();
      const effectiveType = typeOverride ?? currentAttendanceType;
      console.info('[scan] stage=start', { reqId, type: effectiveType, timeoutMs: VERIFY_TIMEOUT_MS });
      // ── 1. requestingChallenge ──────────────────────────────
      setState((prev) => ({
        ...prev,
        state: 'requestingChallenge',
        attendanceTypeOverride: typeOverride ?? prev.attendanceTypeOverride,
        challenge: null,
        verifyResult: null,
        errorMessage: null,
      }));

      // Inject force_kind jika mode pengujian aktif
      const tmState = useTestModeStore.getState();
      const challengePayload = {
        type: effectiveType,
        ...(tmState.isActive && tmState.config.force_kind
          ? { force_kind: tmState.config.force_kind }
          : {}),
      };
      requestChallenge(challengePayload, reqId)
        .then((challenge) => {
          if (cancelledRef.current) return;
          console.info('[scan] stage=challenge_ok', {
            reqId,
            kind: challenge.kind,
            windowSeconds: challenge.window_seconds,
          });
          // ── 2. preparing — hitung mundur 3-2-1 ───────────
          setState((prev) => ({
            ...prev,
            state: 'preparing',
            challenge,
            countdown: 3,
          }));

          let count = 3;
          countdownTimerRef.current = setInterval(() => {
            if (cancelledRef.current) {
              clearCountdown();
              return;
            }
            count -= 1;
            if (count <= 0) {
              clearCountdown();
              if (cancelledRef.current) return;
              // ── 3. recording ───────────────────────────────
              setState((prev) => ({ ...prev, state: 'recording' }));

              const windowSeconds = challenge.window_seconds ?? 5;
              recordingCountdownRef.current = windowSeconds;
              setRecordingCountdown(windowSeconds);

              // Hitung mundur recording bar
              recTimerRef.current = setInterval(() => {
                recordingCountdownRef.current -= 1;
                setRecordingCountdown(recordingCountdownRef.current);
                if (recordingCountdownRef.current <= 0 && recTimerRef.current) {
                  clearInterval(recTimerRef.current);
                  recTimerRef.current = null;
                }
              }, 1000);

              // Mulai rekam video — 480p, mute: true (tidak butuh izin mikrofon)
              if (!cameraRef.current) {
                clearCountdown();
                reset({ errorMessage: 'Kamera tidak tersedia.' });
                return;
              }

              const recStartMs = Date.now();
              cameraRef.current
                .recordAsync({
                  maxDuration: windowSeconds,
                })
                .then(async (recording) => {
                  clearCountdown();
                  const recMs = Date.now() - recStartMs;
                  if (cancelledRef.current) {
                    if (recording?.uri) {
                      try { new File(recording.uri).delete(); } catch { /* ignore */ }
                    }
                    return;
                  }
                  if (!recording?.uri) {
                    reset({ errorMessage: 'Rekaman gagal. Silakan ulangi.' });
                    return;
                  }

                  videoUriRef.current = recording.uri;
                  console.info('[scan] stage=recording_done', { reqId, recMs });

                  // ── 4. uploading ───────────────────────────
                  setState((prev) => ({ ...prev, state: 'uploading' }));

                  const uploadStartMs = Date.now();
                  try {
                    // Baca config test mode secara langsung (getState = no hook)
                    const testMode = useTestModeStore.getState();
                    const extraFields = testMode.isActive
                      ? {
                          dry_run: true,
                          scenario: testMode.config.scenario,
                          variant: testMode.config.variant,
                          lighting: testMode.config.lighting,
                          distance_cm: testMode.config.distance_cm,
                          subject_employee_id:
                            testMode.config.subject_employee_id ?? undefined,
                          note: testMode.config.note || undefined,
                        }
                      : undefined;

                    const result = await verifyAttendance(
                      challenge.challenge_id,
                      recording.uri,
                      extraFields,
                      reqId,
                    );
                    const roundTripMs = Date.now() - uploadStartMs;
                    console.info('[scan] stage=verify_response', {
                      reqId,
                      roundTripMs,
                      status: result.status,
                      reason: result.reason,
                    });

                    // Hapus file video setelah upload (D6)
                    try { new File(recording.uri).delete(); } catch { /* ignore */ }
                    videoUriRef.current = null;
                    if (cancelledRef.current) return;

                    // Jika challenge kedaluwarsa → mulai ulang
                    if (result.reason === 'CHALLENGE_EXPIRED') {
                      reset({
                        errorMessage: REASON_MESSAGES['CHALLENGE_EXPIRED'],
                      });
                      return;
                    }

                    // ── 5. result ──────────────────────────
                    inFlightRef.current = false;
                    setState((prev) => ({
                      ...prev,
                      state: 'result',
                      verifyResult: result,
                    }));
                  } catch (err: unknown) {
                    const roundTripMs = Date.now() - uploadStartMs;
                    try { new File(recording.uri).delete(); } catch { /* ignore */ }
                    videoUriRef.current = null;
                    if (cancelledRef.current) return;

                    const axErr = err as {
                      code?: string;
                      message?: string;
                      response?: {
                        status?: number;
                        data?: { reason?: AttendanceReason; detail?: string };
                      };
                    };
                    console.warn('[scan] stage=verify_error', {
                      reqId,
                      roundTripMs,
                      code: axErr?.code,
                      httpStatus: axErr?.response?.status,
                      message: axErr?.message,
                    });

                    reset({ errorMessage: formatVerifyError(err, reqId, REASON_MESSAGES) });
                  }
                })
                .catch(() => {
                  clearCountdown();
                  if (cancelledRef.current) return;
                  reset({ errorMessage: 'Rekaman gagal. Silakan ulangi.' });
                });
            } else {
              setState((prev) => ({ ...prev, countdown: count }));
            }
          }, 1000);
        })
        .catch((err: unknown) => {
          if (cancelledRef.current) return;
          const axErr = err as {
            code?: string;
            message?: string;
            response?: { status?: number; data?: { detail?: string } };
          };
          console.warn('[scan] stage=challenge_error', {
            reqId,
            code: axErr?.code,
            httpStatus: axErr?.response?.status,
          });
          const detail = axErr?.response?.data?.detail;
          reset({
            errorMessage: detail ?? `Gagal mendapatkan challenge. Periksa koneksi. [${reqId}]`,
          });
        });
    },
    [currentAttendanceType, clearCountdown, reset],
  );

  const { attendanceTypeOverride: _, ...publicState } = state;

  return {
    ...publicState,
    attendanceType: currentAttendanceType,
    start,
    toggleType,
    cancel,
    backToIdle,
    recordingCountdown,
  };
}
