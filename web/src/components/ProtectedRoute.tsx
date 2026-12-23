import { Navigate, Outlet } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { apiRequest } from '@/api/client';
import type { AdminUser } from '@/api/types';
import { useAuthStore } from '@/store/authStore';

export function ProtectedRoute() {
  const token = useAuthStore((s) => s.token);
  const clearSession = useAuthStore((s) => s.clearSession);
  const [checking, setChecking] = useState(Boolean(token));

  useEffect(() => {
    let mounted = true;
    if (!token) {
      setChecking(false);
      return;
    }
    apiRequest<AdminUser>('/auth/me')
      .then(() => {
        if (mounted) setChecking(false);
      })
      .catch(() => {
        clearSession();
        if (mounted) setChecking(false);
      });
    return () => {
      mounted = false;
    };
  }, [token, clearSession]);

  if (!token) {
    return <Navigate to="/admin/login" replace />;
  }
  if (checking) {
    return (
      <div className="empty-state" style={{ paddingTop: 120 }}>
        Memverifikasi sesi admin…
      </div>
    );
  }
  return <Outlet />;
}
