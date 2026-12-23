import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, CheckCircle2, MonitorCheck, ShieldOff } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/api/client';
import type { HealthResponse, WorkstationSession, WorkstationStatus } from '@/api/types';
import { savePreferredCameraId } from '@/features/camera/cameraManager';
import { useWorkstationCamera } from '@/features/camera/useWorkstationCamera';
import { formatIsoDateTimeWib } from '@/lib/format';

export function WorkstationSettingsPage() {
  const queryClient = useQueryClient();
  const camera = useWorkstationCamera(false);
  const [label, setLabel] = useState('Office Workstation');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const { data: status } = useQuery({
    queryKey: ['workstation-status'],
    queryFn: () => apiRequest<WorkstationStatus>('/workstation/status'),
  });

  const { data: health } = useQuery({
    queryKey: ['health'],
    queryFn: () => apiRequest<HealthResponse>('/health', { skipAuth: true }),
  });

  const { data: sessions = [] } = useQuery({
    queryKey: ['workstation-sessions'],
    queryFn: () => apiRequest<WorkstationSession[]>('/workstation/sessions'),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['workstation-status'] });
    void queryClient.invalidateQueries({ queryKey: ['workstation-sessions'] });
  };

  const activateMutation = useMutation({
    mutationFn: () =>
      apiRequest<WorkstationSession>('/workstation/activate', {
        method: 'POST',
        body: JSON.stringify({ workstation_label: label.trim() || 'Office Workstation', replace_existing: true }),
      }),
    onSuccess: (sess) => {
      setFeedback({ ok: true, text: `Workstation "${sess.workstation_label}" berhasil diaktifkan untuk Kiosk (cookie HttpOnly).` });
      refresh();
    },
    onError: (err) => {
      setFeedback({ ok: false, text: err instanceof ApiClientError ? err.message : 'Gagal mengaktifkan workstation.' });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ revoked_count: number }>('/workstation/revoke', {
        method: 'POST',
        body: JSON.stringify({ revoke_all: true }),
      }),
    onSuccess: (res) => {
      setFeedback({ ok: true, text: `${res.revoked_count} sesi Kiosk berhasil dicabut.` });
      refresh();
    },
    onError: (err) => {
      setFeedback({ ok: false, text: err instanceof ApiClientError ? err.message : 'Gagal mencabut sesi Kiosk.' });
    },
  });

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Pengaturan Workstation &amp; Kamera</h1>
          <p className="page-subtitle">Otorisasi sesi Kiosk lokal (HttpOnly cookie), deteksi webcam Logitech, dan status sistem.</p>
        </div>
      </div>

      {feedback && (
        <div className={feedback.ok ? 'alert-success' : 'alert-error'} role="status">
          {feedback.text}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Otorisasi Kiosk Lokal</h2>
            <span className={`badge ${status?.kiosk_authorized ? 'badge-success' : 'badge-warning'}`}>
              {status?.kiosk_authorized ? 'Aktif' : 'Nonaktif'}
            </span>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="field">
              <label htmlFor="ws-label">Label Workstation</label>
              <input
                id="ws-label"
                className="input"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Mis: Lobby Office PC"
              />
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="btn btn-primary" disabled={activateMutation.isPending} onClick={() => activateMutation.mutate()}>
                <MonitorCheck size={16} />
                Aktifkan Kiosk Browser Ini
              </button>
              <button type="button" className="btn btn-danger" disabled={revokeMutation.isPending} onClick={() => revokeMutation.mutate()}>
                <ShieldOff size={16} />
                Cabut Semua Sesi
              </button>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Browser ini menerima sesi <code>HttpOnly; SameSite=Strict</code> terbatas untuk endpoint Kiosk saja (tidak bisa mengakses API Admin). Tidak ada device key statis di bundle web.
            </p>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Uji Webcam Logitech</h2>
            <span className={`badge ${camera.isLogitech ? 'badge-success' : 'badge-neutral'}`}>
              {camera.isLogitech ? 'Logitech Terdeteksi' : camera.status}
            </span>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {camera.errorMessage && <div className="alert-error">{camera.errorMessage}</div>}
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="btn btn-primary" onClick={() => void camera.activateCamera()}>
                <Camera size={16} />
                Aktifkan / Deteksi Kamera
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  savePreferredCameraId(null);
                  setFeedback({ ok: true, text: 'Preferensi kamera lokal direset.' });
                }}
              >
                Reset Pilihan
              </button>
            </div>
            {camera.devices.length > 0 && (
              <div className="field">
                <label htmlFor="ws-cam-select">Kamera Terdeteksi</label>
                <select
                  id="ws-cam-select"
                  className="select"
                  value={camera.selectedDevice?.deviceId ?? ''}
                  onChange={(e) => void camera.selectDevice(e.target.value)}
                >
                  {camera.devices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Kamera (${d.deviceId.slice(0, 8)})`}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div style={{ background: '#070d13', borderRadius: 12, overflow: 'hidden', aspectRatio: '16 / 9', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <video ref={camera.videoRef} autoPlay playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }} />
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Konfigurasi Server &amp; Release Gate</h2>
        </div>
        <div className="card-body" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <span className="badge badge-info">Zona Waktu: {status?.work_schedule.timezone ?? 'Asia/Jakarta'}</span>
          <span className="badge badge-info">Masuk: {status?.work_schedule.work_start_time ?? '08:00'} WIB</span>
          <span className="badge badge-info">Pulang: {status?.work_schedule.work_end_time ?? '15:30'} WIB</span>
          <span className={`badge ${status?.face_verification_release_approved ? 'badge-success' : 'badge-warning'}`}>
            <CheckCircle2 size={13} />
            FACE_VERIFICATION_RELEASE_APPROVED={String(status?.face_verification_release_approved ?? false)}
          </span>
          <span className="badge badge-neutral">Karyawan Terdaftar: {health?.registered_employees ?? 0}</span>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Riwayat Sesi Kiosk</h2>
        </div>
        <div className="table-wrap">
          {sessions.length === 0 ? (
            <div className="empty-state">Belum ada sesi workstation tercatat.</div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Label</th>
                  <th>Dibuat</th>
                  <th>Berakhir</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.session_id}>
                    <td style={{ fontWeight: 600 }}>{s.workstation_label}</td>
                    <td className="tabular" style={{ fontSize: 13 }}>{formatIsoDateTimeWib(s.created_at)}</td>
                    <td className="tabular" style={{ fontSize: 13 }}>{formatIsoDateTimeWib(s.expires_at)}</td>
                    <td>
                      <span className={`badge ${s.is_active ? 'badge-success' : 'badge-neutral'}`}>
                        {s.is_active ? 'Aktif' : s.revoked_at ? 'Dicabut' : 'Kedaluwarsa'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}
