import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Camera, CheckCircle2, LogIn, LogOut, Settings, ShieldAlert, XCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest, ApiClientError } from '@/api/client';
import type { ChallengeResponse, VerifyResponse, WorkstationStatus } from '@/api/types';
import { startVideoRecording, type ActiveRecordingHandle } from '@/features/camera/mediaRecorder';
import { useWorkstationCamera } from '@/features/camera/useWorkstationCamera';
import { classificationLabel, formatIsoTimeWib, formatWibClock } from '@/lib/format';

type FlowPhase = 'idle' | 'challenge' | 'recording' | 'uploading' | 'result';

const CAMERA_STATUS_LABELS: Record<string, { text: string; tone: string }> = {
  idle: { text: 'Menunggu', tone: 'neutral' },
  prompt_needed: { text: 'Perlu Izin Kamera', tone: 'warning' },
  connecting: { text: 'Menghubungkan…', tone: 'info' },
  ready: { text: 'Siap', tone: 'success' },
  recording: { text: 'Merekam', tone: 'danger' },
  disconnected: { text: 'Terputus', tone: 'danger' },
  permission_denied: { text: 'Izin Ditolak', tone: 'danger' },
  busy: { text: 'Kamera Sibuk', tone: 'warning' },
  unavailable: { text: 'Tidak Tersedia', tone: 'danger' },
};

export function KioskPage() {
  const camera = useWorkstationCamera(true);
  const [clock, setClock] = useState(() => formatWibClock(new Date()));
  const [attendanceType, setAttendanceType] = useState<'check_in' | 'check_out'>('check_in');
  const [phase, setPhase] = useState<FlowPhase>('idle');
  const [challenge, setChallenge] = useState<ChallengeResponse | null>(null);
  const [progressPct, setProgressPct] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [verifyResult, setVerifyResult] = useState<VerifyResponse | null>(null);
  const [flowError, setFlowError] = useState<string | null>(null);
  const activeRecordingRef = useRef<ActiveRecordingHandle | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setClock(formatWibClock(new Date())), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    return () => {
      activeRecordingRef.current?.cancel();
      activeRecordingRef.current = null;
    };
  }, []);

  const { data: wsStatus } = useQuery({
    queryKey: ['workstation-status'],
    queryFn: () => apiRequest<WorkstationStatus>('/workstation/status'),
    refetchInterval: 30_000,
  });

  const isReleaseApproved = wsStatus?.face_verification_release_approved === true;
  const isKioskAuthorized = wsStatus?.kiosk_authorized === true;
  const camBadge = CAMERA_STATUS_LABELS[camera.status] ?? { text: camera.status, tone: 'neutral' };

  const resetFlow = () => {
    activeRecordingRef.current?.cancel();
    activeRecordingRef.current = null;
    camera.setRecordingActive(false);
    setPhase('idle');
    setChallenge(null);
    setProgressPct(0);
    setElapsedSec(0);
    setFlowError(null);
  };

  const handleStartScan = async () => {
    if (!camera.stream || camera.status !== 'ready') {
      setFlowError('Kamera belum siap. Aktifkan kamera terlebih dahulu.');
      return;
    }
    if (!isKioskAuthorized) {
      setFlowError('Workstation belum diotorisasi. Hubungi Admin untuk mengaktifkan Kiosk.');
      return;
    }

    setFlowError(null);
    setVerifyResult(null);
    setProgressPct(0);
    setElapsedSec(0);
    setPhase('challenge');

    try {
      // Production sequence: always obtain challenge BEFORE starting MediaRecorder
      const ch = await apiRequest<ChallengeResponse>('/attendance/challenge', {
        method: 'POST',
        body: JSON.stringify({ type: attendanceType }),
        skipAuth: true,
        skipUnauthorizedReset: true,
      });
      setChallenge(ch);
      setPhase('recording');
      camera.setRecordingActive(true);

      const durationMs = Math.min(5000, Math.max(2000, (ch.window_seconds || 5) * 1000));
      const handle = startVideoRecording(camera.stream, {
        durationMs,
        onProgress: (elapsed, total) => {
          setElapsedSec(elapsed / 1000);
          setProgressPct(Math.min(100, (elapsed / total) * 100));
        },
      });
      activeRecordingRef.current = handle;

      const clip = await handle.promise;
      activeRecordingRef.current = null;
      camera.setRecordingActive(false);
      setPhase('uploading');

      const formData = new FormData();
      formData.append('challenge_id', ch.challenge_id);
      formData.append('video', clip.file, clip.file.name);
      // Demo dry_run when release gate is locked; operational when explicitly approved
      formData.append('dry_run', isReleaseApproved ? 'false' : 'true');

      const res = await apiRequest<VerifyResponse>('/attendance/verify', {
        method: 'POST',
        body: formData,
        skipAuth: true,
        skipUnauthorizedReset: true,
      });
      setVerifyResult(res);
      setPhase('result');
    } catch (err) {
      activeRecordingRef.current = null;
      camera.setRecordingActive(false);
      if (err instanceof Error && err.message === 'RECORDING_CANCELLED') {
        setPhase('idle');
        return;
      }
      if (err instanceof ApiClientError) {
        setFlowError(err.message);
      } else if (err instanceof Error) {
        setFlowError(err.message);
      } else {
        setFlowError('Terjadi kesalahan saat verifikasi wajah.');
      }
      setPhase('idle');
    }
  };

  const resultCls = classificationLabel(verifyResult?.attendance?.classification);

  return (
    <div className="kiosk-shell">
      <section className="kiosk-stage" aria-label="Area Kamera Absensi">
        <div className="kiosk-stage-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className={`badge badge-${camBadge.tone}`}>{camBadge.text}</span>
            {camera.selectedDevice && (
              <span className={`badge ${camera.isLogitech ? 'badge-success' : 'badge-neutral'}`}>
                {camera.isLogitech ? 'Logitech Terdeteksi' : 'Kamera Standar'}: {camera.selectedDevice.label || 'Webcam'}
              </span>
            )}
          </div>
          <Link to="/admin/login" className="btn btn-sm" style={{ background: 'rgba(255,255,255,0.08)', color: '#fff' }}>
            <Settings size={14} />
            Admin
          </Link>
        </div>

        <div className="kiosk-video-wrap">
          <video ref={camera.videoRef} autoPlay playsInline muted className="kiosk-video" />
          {camera.status === 'ready' || camera.status === 'recording' ? (
            <div className="face-guide-oval" aria-hidden="true" />
          ) : null}

          {camera.status === 'prompt_needed' && (
            <div className="kiosk-overlay-prompt">
              <Camera size={44} color="#6ac4b7" />
              <h2 style={{ margin: 0, fontSize: 22 }}>Aktifkan Webcam Workstation</h2>
              <p style={{ margin: 0, fontSize: 14, color: 'var(--kiosk-text-muted)', maxWidth: 420 }}>
                Browser memerlukan satu kali izin kamera untuk mendeteksi webcam Logitech secara otomatis. Tidak meminta akses mikrofon.
              </p>
              <button type="button" className="btn btn-primary btn-lg" onClick={() => void camera.activateCamera()}>
                Aktifkan Kamera
              </button>
            </div>
          )}

          {(camera.status === 'permission_denied' || camera.status === 'disconnected' || camera.status === 'busy' || camera.status === 'unavailable') && (
            <div className="kiosk-overlay-prompt">
              <ShieldAlert size={44} color="#ff453a" />
              <h2 style={{ margin: 0, fontSize: 20 }}>Kamera Belum Dapat Digunakan</h2>
              <p style={{ margin: 0, fontSize: 14, color: 'var(--kiosk-text-muted)', maxWidth: 440 }}>
                {camera.errorMessage ?? 'Periksa sambungan webcam USB lalu coba lagi.'}
              </p>
              <button type="button" className="btn btn-primary btn-lg" onClick={() => void camera.activateCamera()}>
                Coba Lagi
              </button>
            </div>
          )}

          {camera.multipleLogitechChoices.length > 1 && camera.status === 'ready' && (
            <div className="kiosk-challenge-banner">
              <div style={{ fontSize: 13, marginBottom: 8 }}>Beberapa kamera Logitech terdeteksi. Pilih kamera utama:</div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                {camera.multipleLogitechChoices.map((d) => (
                  <button key={d.deviceId} type="button" className="btn btn-secondary btn-sm" onClick={() => void camera.selectDevice(d.deviceId)}>
                    {d.label || d.deviceId.slice(0, 8)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {(phase === 'recording' || phase === 'uploading') && challenge && (
            <div className="kiosk-challenge-banner" data-testid="challenge-banner">
              <div style={{ fontSize: 18, fontWeight: 700, color: '#6ac4b7' }}>
                {phase === 'uploading' ? 'Memverifikasi wajah & liveness…' : challenge.instruction}
              </div>
              {phase === 'recording' && (
                <>
                  <div style={{ fontSize: 13, color: 'var(--kiosk-text-muted)', marginTop: 4 }} className="tabular">
                    Merekam: {elapsedSec.toFixed(1)} / {challenge.window_seconds || 5} detik
                  </div>
                  <div className="kiosk-progress">
                    <div className="kiosk-progress-bar" style={{ width: `${progressPct}%` }} />
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </section>

      <aside className="kiosk-panel" aria-label="Panel Absensi">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <img
              src="/pt-hadi-scada-logo.png"
              alt="PT Hadi Scada Inovasindo"
              style={{
                width: 46,
                height: 46,
                borderRadius: 12,
                background: '#ffffff',
                padding: 5,
                objectFit: 'contain',
              }}
            />
            <div>
              <div style={{ fontSize: 16, fontWeight: 700 }}>PT Hadi Scada Inovasindo</div>
              <div style={{ fontSize: 12, color: 'var(--kiosk-text-muted)' }}>Workstation Absensi Wajah</div>
            </div>
          </div>

          <div>
            <div className="kiosk-clock tabular">{clock.time}</div>
            <div style={{ fontSize: 14, color: 'var(--kiosk-text-muted)', marginTop: 4 }}>{clock.date} · WIB</div>
          </div>

          <div
            style={{
              padding: '10px 14px',
              borderRadius: 12,
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid var(--kiosk-border)',
              fontSize: 13,
              display: 'flex',
              justifyContent: 'space-between',
            }}
          >
            <span style={{ color: 'var(--kiosk-text-muted)' }}>Jadwal Resmi</span>
            <strong className="tabular">
              {wsStatus?.work_schedule.work_start_time ?? '08:00'} – {wsStatus?.work_schedule.work_end_time ?? '15:30'} WIB
            </strong>
          </div>

          {!isReleaseApproved && (
            <div
              data-testid="kiosk-release-warning"
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                background: 'rgba(217, 119, 6, 0.16)',
                border: '1px solid rgba(217, 119, 6, 0.45)',
                color: '#fcd34d',
                fontSize: 12,
                lineHeight: 1.45,
              }}
            >
              <strong>Mode Demo / Dry-Run:</strong> Verifikasi wajah belum disetujui untuk absensi operasional (risiko False Acceptance).
            </div>
          )}

          {!isKioskAuthorized && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                background: 'rgba(255, 69, 58, 0.16)',
                border: '1px solid rgba(255, 69, 58, 0.45)',
                color: '#fca5a5',
                fontSize: 12,
                lineHeight: 1.45,
              }}
            >
              Workstation ini belum diotorisasi. Silakan login Admin &rarr; menu <strong>Workstation</strong> &rarr; klik <em>Aktifkan Kiosk Browser Ini</em>.
            </div>
          )}

          <div className="kiosk-toggle" role="tablist" aria-label="Pilih tipe absensi">
            <button
              type="button"
              className={attendanceType === 'check_in' ? 'active' : ''}
              disabled={phase === 'recording' || phase === 'uploading'}
              onClick={() => setAttendanceType('check_in')}
            >
              <LogIn size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Masuk
            </button>
            <button
              type="button"
              className={attendanceType === 'check_out' ? 'active' : ''}
              disabled={phase === 'recording' || phase === 'uploading'}
              onClick={() => setAttendanceType('check_out')}
            >
              <LogOut size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Pulang
            </button>
          </div>

          {flowError && (
            <div className="kiosk-result-box kiosk-result-rejected" role="alert" style={{ fontSize: 13 }}>
              {flowError}
            </div>
          )}

          {phase === 'result' && verifyResult && (
            <div
              className={`kiosk-result-box ${verifyResult.status === 'accepted' ? 'kiosk-result-accepted' : 'kiosk-result-rejected'}`}
              data-testid="verify-result"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 16 }}>
                {verifyResult.status === 'accepted' ? (
                  <CheckCircle2 size={20} color="#30d158" />
                ) : (
                  <XCircle size={20} color="#ff453a" />
                )}
                {verifyResult.message}
              </div>
              {verifyResult.status === 'accepted' && verifyResult.employee && (
                <div style={{ marginTop: 10, fontSize: 13, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div>
                    <strong>{verifyResult.employee.full_name}</strong> ({verifyResult.employee.employee_code})
                  </div>
                  <div className="tabular" style={{ color: 'var(--kiosk-text-muted)' }}>
                    {formatIsoTimeWib(verifyResult.attendance?.at)}
                  </div>
                  {verifyResult.attendance?.classification && (
                    <div style={{ marginTop: 4 }}>
                      <span className={`badge badge-${resultCls.tone}`}>{resultCls.text}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {phase === 'recording' || phase === 'challenge' ? (
            <button type="button" className="btn btn-danger btn-lg" onClick={resetFlow}>
              Batalkan
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-lg"
              disabled={camera.status !== 'ready' || !isKioskAuthorized || phase === 'uploading'}
              onClick={() => void handleStartScan()}
            >
              <Camera size={18} />
              {phase === 'uploading' ? 'Memproses…' : `Mulai Pindai (${attendanceType === 'check_in' ? 'Masuk' : 'Pulang'})`}
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
