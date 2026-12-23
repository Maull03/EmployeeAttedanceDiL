import {
  Activity,
  BarChart3,
  Camera,
  Clock,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  MonitorCheck,
  Users,
} from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/api/client';
import type { WorkstationStatus } from '@/api/types';
import { useAuthStore } from '@/store/authStore';
import { ReleaseGateBanner } from './ReleaseGateBanner';

const NAV_ITEMS = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/employees', label: 'Karyawan', icon: Users },
  { to: '/admin/face-registration', label: 'Registrasi Wajah', icon: Camera },
  { to: '/admin/attendance', label: 'Riwayat Absensi', icon: Clock },
  { to: '/admin/reports', label: 'Laporan', icon: BarChart3 },
  { to: '/admin/evaluation', label: 'Evaluasi', icon: FlaskConical },
  { to: '/admin/workstation', label: 'Workstation', icon: MonitorCheck },
];

export function AdminLayout() {
  const navigate = useNavigate();
  const username = useAuthStore((s) => s.username);
  const clearSession = useAuthStore((s) => s.clearSession);

  const { data: status } = useQuery({
    queryKey: ['workstation-status'],
    queryFn: () => apiRequest<WorkstationStatus>('/workstation/status'),
    refetchInterval: 30_000,
  });

  const handleLogout = () => {
    clearSession();
    navigate('/admin/login', { replace: true });
  };

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div className="sidebar-brand">
          <img
            src="/pt-hadi-scada-logo.png"
            alt="PT Hadi Scada Inovasindo"
            className="sidebar-logo"
          />
          <div>
            <div className="sidebar-brand-name">PT Hadi Scada</div>
            <div className="sidebar-brand-sub">Admin Workstation</div>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Menu Admin">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            >
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <NavLink to="/kiosk" className="btn btn-secondary btn-sm" style={{ width: '100%' }}>
            <Activity size={15} />
            Buka Kiosk
          </NavLink>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            style={{ width: '100%' }}
            onClick={handleLogout}
          >
            <LogOut size={15} />
            Keluar ({username ?? 'Admin'})
          </button>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="badge badge-info">
              Jadwal: {status?.work_schedule.work_start_time ?? '08:00'}–{status?.work_schedule.work_end_time ?? '15:30'} WIB
            </span>
            <span className={`badge ${status?.kiosk_authorized ? 'badge-success' : 'badge-warning'}`}>
              {status?.kiosk_authorized ? 'Kiosk Aktif' : 'Kiosk Belum Diaktifkan'}
            </span>
          </div>
          <span className="badge badge-neutral">Origin: {window.location.origin}</span>
        </header>

        <main className="admin-content">
          {status && !status.face_verification_release_approved && <ReleaseGateBanner />}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
