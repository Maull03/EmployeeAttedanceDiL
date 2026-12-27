import {
  Camera,
  Check,
  CheckCircle2,
  Hourglass,
  LogIn,
  LogOut,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  VideoOff,
  X,
} from 'lucide-react';
import type { ChallengeResponse, VerifyResponse } from '@/api/types';
import type { UseWorkstationCameraResult } from '@/features/camera/useWorkstationCamera';
import { classificationLabel, formatIsoTimeWib } from '@/lib/format';
import { CAMERA_STATUS_META, resolveVerifyReasonMessage } from './kioskMessages';

export type KioskFlowPhase =
  | 'idle'
  | 'challenge'
  | 'preparing'
  | 'recording'
  | 'uploading'
  | 'result';

interface KioskCameraStageProps {
  camera: UseWorkstationCameraResult;
  attendanceType: 'check_in' | 'check_out';
  phase: KioskFlowPhase;
  challenge: ChallengeResponse | null;
  prepareCountdown: number;
  remainingRecordSec: number;
  progressPct: number;
  verifyResult: VerifyResponse | null;
  resultWasDryRun: boolean;
  resultCountdown: number;
  onCancelScan: () => void;
  onRepeatScan: () => void;
  onFinishResult: () => void;
}

export function KioskCameraStage({
  camera,
  attendanceType,
  phase,
  challenge,
  prepareCountdown,
  remainingRecordSec,
  progressPct,
  verifyResult,
  resultWasDryRun,
  resultCountdown,
  onCancelScan,
  onRepeatScan,
  onFinishResult,
}: KioskCameraStageProps) {
  const modeLabel = attendanceType === 'check_in' ? 'Absen Masuk' : 'Absen Pulang';
  const camMeta = CAMERA_STATUS_META[camera.status] ?? CAMERA_STATUS_META.idle;
  const isStreamVisible = camera.status === 'ready' || camera.status === 'recording';
  const isCameraError =
    camera.status === 'permission_denied' ||
    camera.status === 'disconnected' ||
    camera.status === 'busy' ||
    camera.status === 'unavailable';
  const isBusyWarning = camera.status === 'busy';

  let frameState: '' | 'preparing' | 'recording' | 'accepted' | 'rejected' = '';
  if (phase === 'preparing') frameState = 'preparing';
  else if (phase === 'recording') frameState = 'recording';
  else if (phase === 'result' && verifyResult) {
    frameState = verifyResult.status === 'accepted' ? 'accepted' : 'rejected';
  }

  const accepted = verifyResult?.status === 'accepted';
  const resultCls = classificationLabel(verifyResult?.attendance?.classification);
  const rejectedReasonText = verifyResult
    ? resolveVerifyReasonMessage(verifyResult.reason, verifyResult.message)
    : '';

  const badgeToneClass =
    resultCls.tone === 'success'
      ? 'badge-success'
      : resultCls.tone === 'danger'
        ? 'badge-danger'
        : resultCls.tone === 'warning'
          ? 'badge-warning'
          : 'badge-neutral';

  const windowSec = challenge?.window_seconds || 5;

  return (
    <section className="kiosk-stage-card" aria-label="Area Kamera Absensi">
      {/* Top Translucent Glass HUD Bar */}
      <div className="kiosk-hud-bar">
        <div className="kiosk-hud-group">
          <span className="kiosk-hud-pill">
            <span
              className={`kiosk-hud-dot${
                camera.status === 'recording' || camera.status === 'connecting'
                  ? ' kiosk-hud-dot--pulse'
                  : ''
              }`}
              style={{ backgroundColor: camMeta.dotColor }}
              aria-hidden="true"
            />
            <span>{camMeta.label}</span>
          </span>

          {camera.selectedDevice && (
            <span
              className={`kiosk-hud-pill${camera.isLogitech ? ' kiosk-hud-pill--logitech' : ''}`}
              title={camera.selectedDevice.label || 'Webcam'}
            >
              <CheckCircle2 size={13} aria-hidden="true" />
              <span>
                {camera.isLogitech ? 'Logitech Terdeteksi' : 'Kamera Standar'}
                {camera.selectedDevice.label ? `: ${camera.selectedDevice.label}` : ''}
              </span>
            </span>
          )}
        </div>

        <div className="kiosk-hud-group">
          {camera.devices.length > 1 && phase === 'idle' && (
            <select
              className="kiosk-camera-select"
              aria-label="Pilih kamera workstation"
              value={camera.selectedDevice?.deviceId ?? ''}
              onChange={(ev) => {
                if (ev.target.value) {
                  void camera.selectDevice(ev.target.value);
                }
              }}
            >
              {camera.devices.map((device, index) => (
                <option key={device.deviceId || index} value={device.deviceId}>
                  {device.label || `Kamera ${index + 1}`}
                </option>
              ))}
            </select>
          )}

          <span className="kiosk-hud-pill kiosk-hud-pill--mode">
            {attendanceType === 'check_in' ? (
              <LogIn size={13} aria-hidden="true" />
            ) : (
              <LogOut size={13} aria-hidden="true" />
            )}
            <span>{modeLabel}</span>
          </span>
        </div>
      </div>

      {/* Camera Viewport Frame */}
      <div className="kiosk-camera-frame-outer">
        <div
          className={`kiosk-camera-pulse-ring${
            frameState ? ` kiosk-camera-pulse-ring--${frameState}` : ''
          }`}
          aria-hidden="true"
        />

        <div
          className={`kiosk-camera-viewport${
            frameState ? ` kiosk-camera-viewport--${frameState}` : ''
          }`}
        >
          {!isStreamVisible && (
            <div className="kiosk-bio-backdrop" aria-hidden="true">
              <div className="kiosk-bio-ring-outer" />
              <div className="kiosk-bio-ring-mid" />
              <div className="kiosk-bio-ring-core" />
            </div>
          )}

          <video
            ref={camera.videoRef}
            autoPlay
            playsInline
            muted
            className={`kiosk-video-el${isStreamVisible ? '' : ' kiosk-video-el--hidden'}`}
          />

          {/* Double-oval face guide matching CameraFrame.tsx */}
          {isStreamVisible && phase !== 'result' && (
            <div className="kiosk-oval-wrap" aria-hidden="true">
              <div className="kiosk-oval-halo" />
              <div
                className={`kiosk-oval-border${
                  phase === 'recording'
                    ? ' kiosk-oval-border--recording'
                    : phase === 'preparing'
                      ? ' kiosk-oval-border--preparing'
                      : ''
                }`}
              />
            </div>
          )}

          {/* Idle framing guidance pill */}
          {camera.status === 'ready' &&
            phase === 'idle' &&
            camera.multipleLogitechChoices.length <= 1 && (
              <div className="kiosk-ready-hint">
                <Camera size={14} aria-hidden="true" />
                <span>Posisikan wajah di tengah bingkai oval, lalu klik Mulai Pindai</span>
              </div>
            )}

          {/* Multi-Logitech camera chooser */}
          {camera.multipleLogitechChoices.length > 1 &&
            camera.status === 'ready' &&
            phase === 'idle' && (
              <div className="kiosk-picker-banner">
                <div className="kiosk-picker-title">
                  Beberapa kamera Logitech terdeteksi. Pilih kamera utama:
                </div>
                <div className="kiosk-picker-actions">
                  {camera.multipleLogitechChoices.map((device, index) => (
                    <button
                      key={device.deviceId || index}
                      type="button"
                      className="kiosk-picker-btn"
                      onClick={() => void camera.selectDevice(device.deviceId)}
                    >
                      {device.label || device.deviceId.slice(0, 8)}
                    </button>
                  ))}
                </div>
              </div>
            )}

          {/* Permission prompt state (scan.tsx permCard) */}
          {phase === 'idle' && camera.status === 'prompt_needed' && (
            <div className="kiosk-viewport-overlay">
              <div className="kiosk-perm-card">
                <div className="kiosk-perm-icon">
                  <Camera size={28} aria-hidden="true" />
                </div>
                <h2 className="kiosk-perm-title">Izin Kamera Diperlukan</h2>
                <p className="kiosk-perm-desc">
                  Browser memerlukan satu kali izin kamera untuk mendeteksi webcam Logitech secara otomatis dan memindai wajah saat absensi.
                </p>
                <div className="kiosk-perm-pills">
                  <span className="kiosk-perm-chip">
                    <ShieldCheck size={12} aria-hidden="true" />
                    Video Saja
                  </span>
                  <span className="kiosk-perm-chip">
                    <VideoOff size={12} aria-hidden="true" />
                    Tanpa Mikrofon
                  </span>
                  <span className="kiosk-perm-chip">Prioritas Logitech</span>
                </div>
                <button
                  type="button"
                  className="kiosk-perm-btn"
                  onClick={() => void camera.activateCamera()}
                >
                  <Camera size={17} aria-hidden="true" />
                  <span>Aktifkan Kamera</span>
                </button>
              </div>
            </div>
          )}

          {/* Camera initialization state */}
          {phase === 'idle' && (camera.status === 'connecting' || camera.status === 'idle') && (
            <div className="kiosk-loader-overlay">
              <div className="kiosk-loader-ring">
                <div className="kiosk-spinner" />
              </div>
              <h2 className="kiosk-loader-title">
                {camera.status === 'connecting' ? 'Menghubungkan Kamera…' : 'Menyiapkan Kiosk…'}
              </h2>
              <p className="kiosk-loader-sub">
                Mendeteksi webcam workstation dan menyiapkan pratinjau wajah.
              </p>
            </div>
          )}

          {/* Camera unavailable / denied / busy / disconnected state */}
          {phase === 'idle' && isCameraError && (
            <div className="kiosk-viewport-overlay">
              <div className="kiosk-perm-card">
                <div
                  className={`kiosk-perm-icon ${
                    isBusyWarning ? 'kiosk-perm-icon--warning' : 'kiosk-perm-icon--danger'
                  }`}
                >
                  <ShieldAlert size={28} aria-hidden="true" />
                </div>
                <h2 className="kiosk-perm-title">
                  {camMeta.errorTitle ?? 'Kamera Belum Dapat Digunakan'}
                </h2>
                <p className="kiosk-perm-desc">
                  {camera.errorMessage ?? 'Periksa sambungan webcam USB lalu coba lagi.'}
                </p>
                <button
                  type="button"
                  className="kiosk-perm-btn"
                  onClick={() => void camera.activateCamera()}
                >
                  <RefreshCw size={16} aria-hidden="true" />
                  <span>Coba Lagi</span>
                </button>
              </div>
            </div>
          )}

          {/* Requesting challenge / uploading loader overlays (scan.tsx) */}
          {phase === 'challenge' && (
            <div className="kiosk-loader-overlay">
              <div className="kiosk-loader-ring">
                <div className="kiosk-spinner" />
              </div>
              <h2 className="kiosk-loader-title">Meminta tantangan…</h2>
              <p className="kiosk-loader-sub">
                Menyiapkan instruksi verifikasi keaktifan wajah.
              </p>
            </div>
          )}

          {phase === 'uploading' && (
            <div className="kiosk-loader-overlay">
              <div className="kiosk-loader-ring">
                <div className="kiosk-spinner" />
              </div>
              <h2 className="kiosk-loader-title">Memverifikasi…</h2>
              <p className="kiosk-loader-sub">
                Harap tunggu, rekaman sedang diperiksa oleh server.
              </p>
            </div>
          )}

          {/* Active challenge instruction & 3-2-1 prep countdown */}
          {(phase === 'preparing' || phase === 'recording') && challenge && (
            <div
              className="kiosk-challenge-overlay"
              data-testid={phase === 'recording' ? 'challenge-banner' : 'prepare-banner'}
            >
              <div className="kiosk-instruction-box">
                <p className="kiosk-instruction-text">{challenge.instruction}</p>
              </div>

              {phase === 'preparing' && (
                <div className="kiosk-prepare-badge tabular" aria-live="assertive">
                  {prepareCountdown}
                </div>
              )}
            </div>
          )}

          {/* Result overlay matching ResultView.tsx */}
          {phase === 'result' && verifyResult && (
            <div
              className={`kiosk-result-overlay ${
                accepted ? 'kiosk-result-overlay--accepted' : 'kiosk-result-overlay--rejected'
              }`}
              data-testid="verify-result"
              role="status"
              aria-live="polite"
            >
              <div className="kiosk-result-card">
                <div
                  className={`kiosk-result-icon-ring ${
                    accepted
                      ? 'kiosk-result-icon-ring--accepted'
                      : 'kiosk-result-icon-ring--rejected'
                  }`}
                >
                  {accepted ? (
                    <Check size={38} strokeWidth={3} aria-hidden="true" />
                  ) : (
                    <X size={38} strokeWidth={3} aria-hidden="true" />
                  )}
                </div>

                <h2 className="kiosk-result-title">
                  {accepted
                    ? resultWasDryRun
                      ? 'Verifikasi Uji Coba Berhasil'
                      : 'Absensi Berhasil'
                    : 'Absensi Ditolak'}
                </h2>

                {accepted && verifyResult.employee && (
                  <div className="kiosk-result-detail">
                    <div className="kiosk-result-name">{verifyResult.employee.full_name}</div>
                    <div className="kiosk-result-code tabular">
                      {verifyResult.employee.employee_code}
                    </div>
                    <div className="kiosk-result-pills">
                      <span className="kiosk-result-type-pill">
                        {verifyResult.attendance?.type === 'check_out' ? (
                          <LogOut size={13} aria-hidden="true" />
                        ) : (
                          <LogIn size={13} aria-hidden="true" />
                        )}
                        <span>
                          {verifyResult.attendance?.type === 'check_out'
                            ? 'Absen Pulang'
                            : 'Absen Masuk'}
                        </span>
                      </span>

                      {verifyResult.attendance?.classification && (
                        <span className={`badge ${badgeToneClass}`}>{resultCls.text}</span>
                      )}
                    </div>
                    {verifyResult.attendance?.at && (
                      <div className="kiosk-result-time tabular">
                        {formatIsoTimeWib(verifyResult.attendance.at)}
                      </div>
                    )}
                    {resultWasDryRun && (
                      <span
                        className="badge badge-warning"
                        data-testid="result-dry-run-badge"
                      >
                        Mode Uji Coba · Tidak disimpan ke database absensi
                      </span>
                    )}
                  </div>
                )}

                {!accepted && <div className="kiosk-result-reason">{rejectedReasonText}</div>}

                <div className="kiosk-result-buttons">
                  <button
                    type="button"
                    className="kiosk-result-btn-secondary"
                    onClick={onRepeatScan}
                  >
                    <RefreshCw size={16} aria-hidden="true" />
                    <span>Ulangi</span>
                  </button>
                  <button
                    type="button"
                    className={`kiosk-result-btn-primary ${
                      accepted
                        ? 'kiosk-result-btn-primary--accepted'
                        : 'kiosk-result-btn-primary--rejected'
                    }`}
                    onClick={onFinishResult}
                  >
                    <CheckCircle2 size={16} aria-hidden="true" />
                    <span>Selesai</span>
                  </button>
                </div>

                <div className="kiosk-result-auto tabular">
                  Kembali otomatis dalam {resultCountdown} detik…
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Frosted bottom scan dock during preparing/recording (scan.tsx scanSheet + Countdown.tsx) */}
      {(phase === 'preparing' || phase === 'recording') && (
        <div className="kiosk-scan-dock">
          <span
            className={`kiosk-state-pill ${
              phase === 'recording' ? 'kiosk-state-pill--recording' : 'kiosk-state-pill--preparing'
            }`}
          >
            {phase === 'recording' ? (
              <Radio size={14} aria-hidden="true" />
            ) : (
              <Hourglass size={14} aria-hidden="true" />
            )}
            <span>{phase === 'recording' ? 'Merekam' : 'Bersiap…'}</span>
          </span>

          {phase === 'recording' ? (
            <div className="kiosk-record-meter">
              <div className="kiosk-record-track">
                <div className="kiosk-record-fill" style={{ width: `${progressPct}%` }} />
              </div>
              <div className="kiosk-record-caption tabular">
                Merekam… {remainingRecordSec}s / {windowSec}s
              </div>
            </div>
          ) : (
            <div className="kiosk-record-caption tabular">
              Rekaman dimulai dalam {prepareCountdown} detik…
            </div>
          )}

          <button type="button" className="kiosk-dock-cancel" onClick={onCancelScan}>
            Batal
          </button>
        </div>
      )}
    </section>
  );
}
