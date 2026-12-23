import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/api/client';
import type { LoginResponse } from '@/api/types';
import { useAuthStore } from '@/store/authStore';

export function LoginPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('Username dan password wajib diisi.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<LoginResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
        skipAuth: true,
        skipUnauthorizedReset: true,
      });
      setSession(res.access_token, username.trim());
      navigate('/admin', { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Tidak dapat terhubung ke server workstation.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <img
            src="/pt-hadi-scada-logo.png"
            alt="PT Hadi Scada Inovasindo"
            style={{
              width: 64,
              height: 64,
              objectFit: 'contain',
              borderRadius: 16,
              border: '1px solid var(--border)',
              padding: 8,
              background: '#ffffff',
              marginBottom: 12,
            }}
          />
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>Admin Workstation</h1>
          <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
            PT Hadi Scada Inovasindo · Sistem Absensi Wajah
          </p>
        </div>

        {error && (
          <div className="alert-error" style={{ marginBottom: 16 }} role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="field">
            <label htmlFor="login-username">Username Admin</label>
            <input
              id="login-username"
              className="input"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Masukkan username"
            />
          </div>

          <div className="field">
            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              className="input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan password"
            />
          </div>

          <button type="submit" className="btn btn-primary btn-lg" disabled={submitting} style={{ marginTop: 6 }}>
            <Lock size={16} />
            {submitting ? 'Memproses…' : 'Masuk ke Dashboard'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: 18 }}>
          <a href="/kiosk" style={{ fontSize: 13, color: 'var(--accent)', textDecoration: 'none', fontWeight: 600 }}>
            Kembali ke Layar Kiosk Absensi
          </a>
        </div>
      </div>
    </div>
  );
}
