import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudOff,
  Loader2,
  LogIn,
  LogOut,
  ScanFace,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { KioskFlowPhase } from './KioskCameraStage';

interface TodaySummaryCounts {
  checkedIn: number;
  checkedOut: number;
  notCheckedIn: number;
}

interface KioskControlCardProps {
  clock: { time: string; date: string };
  serverState: 'checking' | 'ok' | 'down';
  serverErrorDetail: string | null;
  workSchedule: { work_start_time: string; work_end_time: string };
  isKioskAuthorized: boolean;
  todaySummary: TodaySummaryCounts | null;
  attendanceType: 'check_in' | 'check_out';
  onSelectAttendanceType: (type: 'check_in' | 'check_out') => void;
  phase: KioskFlowPhase;
  cameraReady: boolean;
  flowError: string | null;
  onStartScan: () => void;
  onCancelScan: () => void;
}

export function KioskControlCard({
  clock,
  serverState,
  serverErrorDetail,
  workSchedule,
  isKioskAuthorized,
  todaySummary,
  attendanceType,
  onSelectAttendanceType,
  phase,
  cameraReady,
  flowError,
  onStartScan,
  onCancelScan,
}: KioskControlCardProps) {
  const isScanning =
    phase === 'challenge' || phase === 'preparing' || phase === 'recording';
  const isUploading = phase === 'uploading';
  const toggleDisabled = isScanning || isUploading;
  const serverDown = serverState === 'down';
  const canStart = serverState === 'ok' && isKioskAuthorized && cameraReady && !isUploading;

  return (
    <aside className="kiosk-hero-card" aria-label="Panel Kontrol Absensi">
      <div className="kiosk-hero-top">
        {/* Server Status HUD Pill */}
        <div
          className={`kiosk-server-pill ${
            serverState === 'ok'
              ? 'kiosk-server-pill--ok'
              : serverState === 'down'
                ? 'kiosk-server-pill--down'
                : 'kiosk-server-pill--checking'
          }`}
        >
          {serverState === 'ok' ? (
            <CheckCircle2 size={15} aria-hidden="true" />
          ) : serverState === 'down' ? (
            <CloudOff size={15} aria-hidden="true" />
          ) : (
            <Loader2 size={14} aria-hidden="true" />
          )}
          <span>
            {serverState === 'ok'
              ? 'Server terhubung'
              : serverState === 'down'
                ? 'Server tidak terhubung'
                : 'Memeriksa server…'}
          </span>
        </div>

        {/* Live Tabular WIB Clock & Date */}
        <div className="kiosk-clock-block">
          <div className="kiosk-wib-time tabular" aria-label="Waktu saat ini WIB">
            {clock.time}
          </div>
          <div className="kiosk-wib-date">{clock.date}</div>
        </div>

        {/* Official Work Schedule Strip */}
        <div className="kiosk-schedule-strip">
          <span>Jadwal Resmi</span>
          <strong className="tabular">
            {workSchedule.work_start_time} – {workSchedule.work_end_time} WIB
          </strong>
        </div>

        {/* Today Attendance KPI Tiles (index.tsx) */}
        <div className="kiosk-kpi-row" aria-label="Ringkasan Kehadiran Hari Ini">
          <div className="kiosk-kpi-tile">
            <div className="kiosk-kpi-icon kiosk-kpi-icon--in">
              <LogIn size={14} aria-hidden="true" />
            </div>
            <div
              className={`kiosk-kpi-value tabular${
                todaySummary === null ? ' kiosk-kpi-value--muted' : ''
              }`}
              data-testid="kpi-checked-in"
            >
              {todaySummary === null ? '—' : todaySummary.checkedIn}
            </div>
            <div className="kiosk-kpi-label">Hadir</div>
          </div>

          <div className="kiosk-kpi-tile">
            <div className="kiosk-kpi-icon kiosk-kpi-icon--out">
              <LogOut size={14} aria-hidden="true" />
            </div>
            <div
              className={`kiosk-kpi-value tabular${
                todaySummary === null ? ' kiosk-kpi-value--muted' : ''
              }`}
              data-testid="kpi-checked-out"
            >
              {todaySummary === null ? '—' : todaySummary.checkedOut}
            </div>
            <div className="kiosk-kpi-label">Pulang</div>
          </div>

          <div className="kiosk-kpi-tile">
            <div className="kiosk-kpi-icon kiosk-kpi-icon--pending">
              <Clock size={14} aria-hidden="true" />
            </div>
            <div
              className={`kiosk-kpi-value tabular${
                todaySummary === null ? ' kiosk-kpi-value--muted' : ''
              }`}
              data-testid="kpi-not-checked-in"
            >
              {todaySummary === null ? '—' : todaySummary.notCheckedIn}
            </div>
            <div className="kiosk-kpi-label">Belum Absen</div>
          </div>
        </div>
      </div>

      <div className="kiosk-hero-controls">
        {/* Segmented Pill Toggle: Masuk | Pulang */}
        <div className="kiosk-pill-toggle" role="tablist" aria-label="Pilih tipe absensi">
          <button
            type="button"
            role="tab"
            aria-selected={attendanceType === 'check_in'}
            className={`kiosk-pill-option${
              attendanceType === 'check_in' ? ' kiosk-pill-option--active' : ''
            }`}
            disabled={toggleDisabled}
            onClick={() => onSelectAttendanceType('check_in')}
          >
            <LogIn size={16} aria-hidden="true" />
            <span>Masuk</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={attendanceType === 'check_out'}
            className={`kiosk-pill-option${
              attendanceType === 'check_out' ? ' kiosk-pill-option--active' : ''
            }`}
            disabled={toggleDisabled}
            onClick={() => onSelectAttendanceType('check_out')}
          >
            <LogOut size={16} aria-hidden="true" />
            <span>Pulang</span>
          </button>
        </div>

        {/* Workstation Authorization Notice */}
        {serverState === 'ok' && !isKioskAuthorized && (
          <div className="kiosk-auth-notice">
            <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
            <span>
              Workstation ini belum diotorisasi. Login Admin &rarr; menu{' '}
              <strong>Workstation</strong> &rarr; klik <em>Aktifkan Kiosk Browser Ini</em>.
            </span>
          </div>
        )}

        {/* Flow Error Alert */}
        {flowError && (
          <div className="kiosk-flow-error" role="alert">
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
            <span>{flowError}</span>
          </div>
        )}

        {/* Primary Action CTA */}
        {isScanning ? (
          <button
            type="button"
            className="kiosk-scan-cta kiosk-scan-cta--cancel"
            onClick={onCancelScan}
          >
            <span className="kiosk-scan-cta-row">
              <X size={19} aria-hidden="true" />
              <span>Batalkan Pemindaian</span>
            </span>
          </button>
        ) : (
          <button
            type="button"
            className="kiosk-scan-cta"
            disabled={!canStart}
            onClick={onStartScan}
          >
            <span className="kiosk-scan-cta-row">
              {serverDown ? (
                <AlertTriangle size={20} aria-hidden="true" />
              ) : isUploading ? (
                <Loader2 size={20} aria-hidden="true" />
              ) : (
                <ScanFace size={21} aria-hidden="true" />
              )}
              <span>
                {serverDown
                  ? 'Server Tidak Tersedia'
                  : isUploading
                    ? 'Memverifikasi…'
                    : 'Mulai Pindai'}
              </span>
            </span>
            {!serverDown && !isUploading && (
              <span className="kiosk-scan-cta-sub">
                Verifikasi biometrik wajah ·{' '}
                {attendanceType === 'check_in' ? 'Absen Masuk' : 'Absen Pulang'}
              </span>
            )}
          </button>
        )}

        {/* Offline Box (index.tsx) */}
        {serverDown && (
          <div className="kiosk-offline-box">
            <p className="kiosk-offline-title">
              Pastikan server lokal menyala di komputer workstation ini.
            </p>
            <p className="kiosk-offline-debug">
              Target: {window.location.origin}/api/v1
              {serverErrorDetail ? ` (${serverErrorDetail})` : ''}
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
