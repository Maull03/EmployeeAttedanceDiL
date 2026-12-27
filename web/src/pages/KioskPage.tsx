import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FlaskConical, MonitorCheck, Settings } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest, ApiClientError } from '@/api/client';
import { SHOW_RELEASE_GATE_BANNERS } from '@/components/ReleaseGateBanner';
import type {
  ChallengeResponse,
  TodayAttendanceItem,
  VerifyResponse,
  WorkstationStatus,
} from '@/api/types';
import { startVideoRecording, type ActiveRecordingHandle } from '@/features/camera/mediaRecorder';
import { useWorkstationCamera } from '@/features/camera/useWorkstationCamera';
import { KioskCameraStage, type KioskFlowPhase } from '@/features/kiosk/KioskCameraStage';
import { KioskControlCard } from '@/features/kiosk/KioskControlCard';
import { KIOSK_REASON_MESSAGES } from '@/features/kiosk/kioskMessages';
import { formatWibClock } from '@/lib/format';

export interface KioskPageProps {
  prepareSeconds?: number;
  resultAutoCloseSeconds?: number;
  showReleaseBanner?: boolean;
}

const DEFAULT_SCHEDULE = {
  work_start_time: '08:00',
  work_end_time: '15:30',
};

export function KioskPage({
  prepareSeconds = 3,
  resultAutoCloseSeconds = 4,
  showReleaseBanner = SHOW_RELEASE_GATE_BANNERS,
}: KioskPageProps = {}) {
  const camera = useWorkstationCamera(true);
  const [clock, setClock] = useState(() => formatWibClock(new Date()));
  const [attendanceType, setAttendanceType] = useState<'check_in' | 'check_out'>('check_in');
  const [phase, setPhase] = useState<KioskFlowPhase>('idle');
  const [challenge, setChallenge] = useState<ChallengeResponse | null>(null);
  const [prepareCountdown, setPrepareCountdown] = useState(prepareSeconds);
  const [progressPct, setProgressPct] = useState(0);
  const [remainingRecordSec, setRemainingRecordSec] = useState(5);
  const [verifyResult, setVerifyResult] = useState<VerifyResponse | null>(null);
  const [resultWasDryRun, setResultWasDryRun] = useState(false);
  const [resultCountdown, setResultCountdown] = useState(resultAutoCloseSeconds);
  const [flowError, setFlowError] = useState<string | null>(null);

  const activeRecordingRef = useRef<ActiveRecordingHandle | null>(null);
  const prepareTimerRef = useRef<number | null>(null);
  const resultTimerRef = useRef<number | null>(null);
  const flowCancelledRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (prepareTimerRef.current !== null) {
      window.clearInterval(prepareTimerRef.current);
      prepareTimerRef.current = null;
    }
    if (resultTimerRef.current !== null) {
      window.clearInterval(resultTimerRef.current);
      resultTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setClock(formatWibClock(new Date())), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    return () => {
      flowCancelledRef.current = true;
      clearTimers();
      activeRecordingRef.current?.cancel();
      activeRecordingRef.current = null;
    };
  }, [clearTimers]);

  const {
    data: wsStatus,
    isError: wsError,
    error: wsErrorObj,
  } = useQuery({
    queryKey: ['workstation-status'],
    queryFn: () =>
      apiRequest<WorkstationStatus>('/workstation/status', {
        skipAuth: true,
        skipUnauthorizedReset: true,
      }),
    refetchInterval: 30_000,
    retry: 1,
  });

  const serverState: 'checking' | 'ok' | 'down' = wsStatus
    ? 'ok'
    : wsError
      ? 'down'
      : 'checking';
  const serverErrorDetail =
    wsError && wsErrorObj instanceof Error ? wsErrorObj.message : null;

  const isReleaseApproved = wsStatus?.face_verification_release_approved === true;
  const isKioskAuthorized = wsStatus?.kiosk_authorized === true;
  const workSchedule = wsStatus?.work_schedule ?? DEFAULT_SCHEDULE;

  const { data: todayRows, refetch: refetchToday } = useQuery({
    queryKey: ['kiosk-today-attendance'],
    queryFn: () =>
      apiRequest<TodayAttendanceItem[]>('/attendance/today', {
        skipAuth: true,
        skipUnauthorizedReset: true,
      }),
    enabled: serverState === 'ok' && isKioskAuthorized,
    refetchInterval: 30_000,
    retry: 1,
  });

  const todaySummary = useMemo(() => {
    if (!Array.isArray(todayRows)) return null;
    const total = todayRows.length;
    const checkedIn = todayRows.filter((row) => row.check_in_at !== null).length;
    const checkedOut = todayRows.filter((row) => row.check_out_at !== null).length;
    return {
      checkedIn,
      checkedOut,
      notCheckedIn: Math.max(0, total - checkedIn),
    };
  }, [todayRows]);

  const resetFlow = useCallback(() => {
    flowCancelledRef.current = true;
    clearTimers();
    activeRecordingRef.current?.cancel();
    activeRecordingRef.current = null;
    camera.setRecordingActive(false);
    setPhase('idle');
    setChallenge(null);
    setPrepareCountdown(prepareSeconds);
    setProgressPct(0);
    setRemainingRecordSec(5);
    setVerifyResult(null);
    setResultWasDryRun(false);
    setResultCountdown(resultAutoCloseSeconds);
    setFlowError(null);
  }, [camera, clearTimers, prepareSeconds, resultAutoCloseSeconds]);

  // Auto-return countdown while displaying verification result (ResultView.tsx)
  useEffect(() => {
    if (phase !== 'result') return;
    setResultCountdown(resultAutoCloseSeconds);
    let remaining = resultAutoCloseSeconds;

    resultTimerRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        if (resultTimerRef.current !== null) {
          window.clearInterval(resultTimerRef.current);
          resultTimerRef.current = null;
        }
        resetFlow();
      } else {
        setResultCountdown(remaining);
      }
    }, 1000);

    return () => {
      if (resultTimerRef.current !== null) {
        window.clearInterval(resultTimerRef.current);
        resultTimerRef.current = null;
      }
    };
  }, [phase, resetFlow, resultAutoCloseSeconds]);

  const executeRecordingAndVerify = useCallback(
    async (ch: ChallengeResponse) => {
      if (flowCancelledRef.current || !camera.stream) return;

      const windowSec = Math.min(5, Math.max(2, ch.window_seconds || 5));
      const durationMs = windowSec * 1000;
      setRemainingRecordSec(windowSec);
      setProgressPct(0);
      setPhase('recording');
      camera.setRecordingActive(true);

      const handle = startVideoRecording(camera.stream, {
        durationMs,
        onProgress: (elapsed, total) => {
          setProgressPct(Math.min(100, (elapsed / total) * 100));
          setRemainingRecordSec(Math.max(0, Math.ceil((total - elapsed) / 1000)));
        },
      });
      activeRecordingRef.current = handle;

      const clip = await handle.promise;
      activeRecordingRef.current = null;
      camera.setRecordingActive(false);
      if (flowCancelledRef.current) return;

      setPhase('uploading');

      const formData = new FormData();
      const useDryRun = !isReleaseApproved;
      formData.append('challenge_id', ch.challenge_id);
      formData.append('video', clip.file, clip.file.name);
      // Demo dry_run when release gate is locked; operational when explicitly approved
      formData.append('dry_run', useDryRun ? 'true' : 'false');

      const res = await apiRequest<VerifyResponse>('/attendance/verify', {
        method: 'POST',
        body: formData,
        skipAuth: true,
        skipUnauthorizedReset: true,
      });

      if (flowCancelledRef.current) return;

      if (res.reason === 'CHALLENGE_EXPIRED') {
        setPhase('idle');
        setChallenge(null);
        setFlowError(KIOSK_REASON_MESSAGES.CHALLENGE_EXPIRED);
        return;
      }

      const detectedDryRun =
        useDryRun || /\(uji coba\)/i.test(res.message || '');
      setResultWasDryRun(detectedDryRun);
      setVerifyResult(res);
      setPhase('result');

      if (res.status === 'accepted' && !detectedDryRun && isKioskAuthorized) {
        void refetchToday();
      }
    },
    [camera, isKioskAuthorized, isReleaseApproved, refetchToday],
  );

  const handleVerifyError = useCallback(
    (err: unknown) => {
      activeRecordingRef.current = null;
      clearTimers();
      camera.setRecordingActive(false);
      if (err instanceof Error && err.message === 'RECORDING_CANCELLED') {
        setPhase('idle');
        setChallenge(null);
        return;
      }
      if (err instanceof ApiClientError || err instanceof Error) {
        setFlowError(err.message);
      } else {
        setFlowError('Terjadi kesalahan saat verifikasi wajah.');
      }
      setPhase('idle');
      setChallenge(null);
    },
    [camera, clearTimers],
  );

  const handleStartScan = useCallback(async () => {
    if (!camera.stream || camera.status !== 'ready') {
      setFlowError('Kamera belum siap. Aktifkan kamera terlebih dahulu.');
      return;
    }
    if (!isKioskAuthorized) {
      setFlowError(
        'Workstation belum diotorisasi. Hubungi Admin untuk mengaktifkan Kiosk.',
      );
      return;
    }

    flowCancelledRef.current = false;
    clearTimers();
    setFlowError(null);
    setVerifyResult(null);
    setProgressPct(0);
    setPrepareCountdown(prepareSeconds);
    setPhase('challenge');

    try {
      // Production sequence: always obtain challenge BEFORE starting MediaRecorder
      const ch = await apiRequest<ChallengeResponse>('/attendance/challenge', {
        method: 'POST',
        body: JSON.stringify({ type: attendanceType }),
        skipAuth: true,
        skipUnauthorizedReset: true,
      });

      if (flowCancelledRef.current) return;
      setChallenge(ch);

      if (prepareSeconds > 0) {
        setPhase('preparing');
        setPrepareCountdown(prepareSeconds);
        let remaining = prepareSeconds;

        prepareTimerRef.current = window.setInterval(() => {
          if (flowCancelledRef.current) {
            clearTimers();
            return;
          }
          remaining -= 1;
          if (remaining <= 0) {
            if (prepareTimerRef.current !== null) {
              window.clearInterval(prepareTimerRef.current);
              prepareTimerRef.current = null;
            }
            void executeRecordingAndVerify(ch).catch(handleVerifyError);
          } else {
            setPrepareCountdown(remaining);
          }
        }, 1000);
      } else {
        await executeRecordingAndVerify(ch);
      }
    } catch (err) {
      handleVerifyError(err);
    }
  }, [
    attendanceType,
    camera.status,
    camera.stream,
    clearTimers,
    executeRecordingAndVerify,
    handleVerifyError,
    isKioskAuthorized,
    prepareSeconds,
  ]);

  const handleRepeatScan = useCallback(() => {
    resetFlow();
    if (camera.status === 'ready' && isKioskAuthorized && serverState === 'ok') {
      void handleStartScan();
    }
  }, [camera.status, handleStartScan, isKioskAuthorized, resetFlow, serverState]);

  return (
    <div className="kiosk-root">
      <div className="kiosk-decor-top" aria-hidden="true" />
      <div className="kiosk-decor-bottom" aria-hidden="true" />

      <div className="kiosk-container">
        {/* Release Gate / Demo Mode Banner (index.tsx testBanner) — disabled via SHOW_RELEASE_GATE_BANNERS */}
        {showReleaseBanner && !isReleaseApproved && (
          <div className="kiosk-mode-banner" data-testid="kiosk-release-warning">
            <span className="kiosk-mode-banner-title">
              <FlaskConical size={14} aria-hidden="true" />
              Mode Demo / Dry-Run Aktif
            </span>
            <span className="kiosk-mode-banner-sub">
              Verifikasi wajah belum disetujui untuk absensi operasional (risiko False Acceptance).
            </span>
          </div>
        )}

        {/* Top Brand Bar (index.tsx topBar) */}
        <header className="kiosk-topbar">
          <div className="kiosk-brand">
            <div className="kiosk-brand-box">
              <img
                src="/pt-hadi-scada-logo.png"
                alt="Logo PT Hadi Scada Inovasindo"
                className="kiosk-brand-logo"
              />
            </div>
            <div className="kiosk-brand-text">
              <span className="kiosk-company-name">PT Hadi Scada Inovasindo</span>
              <span className="kiosk-company-sub">Sistem Absensi Wajah</span>
            </div>
          </div>

          <div className="kiosk-topbar-actions">
            {isKioskAuthorized && wsStatus?.workstation_label && (
              <span className="kiosk-station-chip">
                <MonitorCheck size={14} aria-hidden="true" />
                <span>{wsStatus.workstation_label}</span>
              </span>
            )}
            <Link to="/admin/login" className="kiosk-admin-pill">
              <Settings size={15} aria-hidden="true" />
              <span>Admin</span>
            </Link>
          </div>
        </header>

        {/* Desktop Two-Column Kiosk Terminal */}
        <main className="kiosk-grid">
          <KioskCameraStage
            camera={camera}
            attendanceType={attendanceType}
            phase={phase}
            challenge={challenge}
            prepareCountdown={prepareCountdown}
            remainingRecordSec={remainingRecordSec}
            progressPct={progressPct}
            verifyResult={verifyResult}
            resultWasDryRun={resultWasDryRun}
            resultCountdown={resultCountdown}
            onCancelScan={resetFlow}
            onRepeatScan={handleRepeatScan}
            onFinishResult={resetFlow}
          />

          <KioskControlCard
            clock={clock}
            serverState={serverState}
            serverErrorDetail={serverErrorDetail}
            workSchedule={workSchedule}
            isKioskAuthorized={isKioskAuthorized}
            todaySummary={todaySummary}
            attendanceType={attendanceType}
            onSelectAttendanceType={setAttendanceType}
            phase={phase}
            cameraReady={camera.status === 'ready'}
            flowError={flowError}
            onStartScan={() => void handleStartScan()}
            onCancelScan={resetFlow}
          />
        </main>
      </div>
    </div>
  );
}
