import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { apiRequest } from '@/api/client';
import type { Employee, HealthResponse, TodayAttendanceItem, WorkstationStatus } from '@/api/types';
import { classificationLabel, formatIsoTimeWib } from '@/lib/format';

export function DashboardPage() {
  const { data: health } = useQuery({
    queryKey: ['health'],
    queryFn: () => apiRequest<HealthResponse>('/health', { skipAuth: true }),
    refetchInterval: 30_000,
  });

  const { data: employees = [] } = useQuery({
    queryKey: ['employees-all'],
    queryFn: () => apiRequest<Employee[]>('/employees'),
  });

  const { data: wsStatus } = useQuery({
    queryKey: ['workstation-status'],
    queryFn: () => apiRequest<WorkstationStatus>('/workstation/status'),
  });

  const { data: today = [] } = useQuery({
    queryKey: ['today-attendance-admin'],
    queryFn: () => apiRequest<TodayAttendanceItem[]>('/attendance/today'),
    enabled: Boolean(wsStatus?.kiosk_authorized),
    refetchInterval: 30_000,
  });

  const activeCount = employees.filter((e) => e.is_active).length;
  const inactiveCount = employees.length - activeCount;
  const enrolledCount = employees.filter((e) => e.face_registered).length;
  const presentToday = today.filter((t) => t.check_in_at !== null).length;
  const lateToday = today.filter((t) => t.check_in_status === 'LATE').length;
  const earlyToday = today.filter((t) => t.check_out_status === 'EARLY_DEPARTURE').length;

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard Operasional</h1>
          <p className="page-subtitle">Ringkasan karyawan, kesiapan model AI, dan kehadiran hari ini.</p>
        </div>
        <div className="toolbar-group">
          <Link to="/admin/employees" className="btn btn-secondary btn-sm">Kelola Karyawan</Link>
          <Link to="/admin/workstation" className="btn btn-primary btn-sm">Pengaturan Workstation</Link>
        </div>
      </div>

      <section className="kpi-grid" aria-label="Ringkasan Statistik">
        <div className="kpi-card">
          <span className="kpi-label">Total Karyawan</span>
          <span className="kpi-value tabular">{employees.length}</span>
          <span className="kpi-hint">{activeCount} aktif · {inactiveCount} nonaktif</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Wajah Terdaftar</span>
          <span className="kpi-value tabular">{enrolledCount}</span>
          <span className="kpi-hint">dari {activeCount} karyawan aktif</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Hadir Hari Ini</span>
          <span className="kpi-value tabular">{wsStatus?.kiosk_authorized ? presentToday : '—'}</span>
          <span className="kpi-hint">{wsStatus?.kiosk_authorized ? 'Data langsung WIB' : 'Aktifkan Kiosk dahulu'}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Terlambat (&gt;08:00)</span>
          <span className="kpi-value tabular">{wsStatus?.kiosk_authorized ? lateToday : '—'}</span>
          <span className="kpi-hint">Batas masuk 08:00 WIB</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Pulang Cepat (&lt;15:30)</span>
          <span className="kpi-value tabular">{wsStatus?.kiosk_authorized ? earlyToday : '—'}</span>
          <span className="kpi-hint">Batas pulang 15:30 WIB</span>
        </div>
      </section>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Status Model AI Lokal</h2>
          <span className={`badge ${health?.status === 'ok' ? 'badge-success' : 'badge-danger'}`}>
            {health?.status === 'ok' ? 'Backend Siap' : 'Tidak Terhubung'}
          </span>
        </div>
        <div className="card-body" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <span className={`badge ${health?.models.yolo ? 'badge-success' : 'badge-warning'}`}>
            YOLOv8: {health?.models.yolo ? 'Aktif' : 'Belum Dimuat'}
          </span>
          <span className={`badge ${health?.models.landmarks ? 'badge-success' : 'badge-warning'}`}>
            MediaPipe Landmarker: {health?.models.landmarks ? 'Aktif' : 'Belum Dimuat'}
          </span>
          <span className={`badge ${health?.models.facenet ? 'badge-success' : 'badge-warning'}`}>
            FaceNet 512-d: {health?.models.facenet ? 'Aktif' : 'Belum Dimuat'}
          </span>
          <span className={`badge ${wsStatus?.kiosk_authorized ? 'badge-success' : 'badge-warning'}`}>
            Sesi Kiosk: {wsStatus?.kiosk_authorized ? wsStatus.workstation_label : 'Belum Diaktifkan'}
          </span>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Absensi Hari Ini (WIB)</h2>
          <Link to="/admin/attendance" className="btn btn-secondary btn-sm">Lihat Riwayat</Link>
        </div>
        <div className="table-wrap">
          {!wsStatus?.kiosk_authorized ? (
            <div className="empty-state">
              Aktifkan sesi Kiosk lokal pada menu <strong>Workstation</strong> untuk memantau status absensi hari ini.
            </div>
          ) : today.length === 0 ? (
            <div className="empty-state">Belum ada karyawan aktif terdaftar.</div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Nama Karyawan</th>
                  <th>Jam Masuk</th>
                  <th>Status Masuk</th>
                  <th>Jam Pulang</th>
                  <th>Status Pulang</th>
                </tr>
              </thead>
              <tbody>
                {today.map((row) => {
                  const inCls = classificationLabel(row.check_in_status);
                  const outCls = classificationLabel(row.check_out_status);
                  return (
                    <tr key={row.employee_id}>
                      <td className="tabular">{row.employee_code}</td>
                      <td style={{ fontWeight: 600 }}>{row.full_name}</td>
                      <td className="tabular">{formatIsoTimeWib(row.check_in_at)}</td>
                      <td>
                        <span className={`badge badge-${inCls.tone}`}>{inCls.text}</span>
                      </td>
                      <td className="tabular">{formatIsoTimeWib(row.check_out_at)}</td>
                      <td>
                        <span className={`badge badge-${outCls.tone}`}>{outCls.text}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}
