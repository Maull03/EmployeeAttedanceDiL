import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { apiRequest } from '@/api/client';
import { useAuthStore } from '@/store/authStore';
import { classificationLabel } from '@/lib/format';
import { AdminLayout } from '@/components/AdminLayout';
import { ReleaseGateBanner } from '@/components/ReleaseGateBanner';
import { KioskPage } from '@/pages/KioskPage';

function wrapWithQuery(ui: React.ReactElement, initialPath = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialPath]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Workstation API auth, release gate, and classifications', () => {
  beforeEach(() => {
    useAuthStore.getState().clearSession();
    vi.restoreAllMocks();
  });

  it('clears admin session on HTTP 401 and attaches X-Workstation-Client header', async () => {
    useAuthStore.getState().setSession('jwt-abc', 'admin');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 'TOKEN_EXPIRED', detail: 'Expired' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(apiRequest('/employees')).rejects.toThrow('Expired');
    expect(useAuthStore.getState().token).toBeNull();
    const sentHeaders = fetchSpy.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(sentHeaders['X-Workstation-Client']).toBe('web');
  });

  it('hides release gate banner in Admin layout by default while keeping component reusable', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          kiosk_authorized: false,
          session_id: null,
          workstation_label: null,
          expires_at: null,
          face_verification_release_approved: false,
          work_schedule: { timezone: 'Asia/Jakarta', work_start_time: '08:00', work_end_time: '15:30' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    wrapWithQuery(
      <Routes>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<div>Dash Content</div>} />
        </Route>
      </Routes>,
      '/admin',
    );

    await waitFor(() => {
      expect(screen.getByText('Dash Content')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('release-gate-banner')).not.toBeInTheDocument();

    render(<ReleaseGateBanner enabled />);
    expect(screen.getByTestId('release-gate-banner')).toBeInTheDocument();
    expect(screen.getByText(/FACE_VERIFICATION_RELEASE_APPROVED=false/i)).toBeInTheDocument();
  });

  it('shows Aktifkan Kamera prompt and hides demo banner by default on Kiosk', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn(),
        enumerateDevices: vi.fn().mockResolvedValue([]),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          kiosk_authorized: false,
          session_id: null,
          workstation_label: null,
          expires_at: null,
          face_verification_release_approved: false,
          work_schedule: { timezone: 'Asia/Jakarta', work_start_time: '08:00', work_end_time: '15:30' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    wrapWithQuery(<KioskPage />, '/kiosk');
    await waitFor(() => {
      expect(screen.getByText('Aktifkan Kamera')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('kiosk-release-warning')).not.toBeInTheDocument();
  });

  it('formats ON_TIME, LATE, and EARLY_DEPARTURE schedule badges', () => {
    expect(classificationLabel('ON_TIME')).toEqual({ text: 'Tepat Waktu', tone: 'success' });
    expect(classificationLabel('LATE')).toEqual({ text: 'Terlambat', tone: 'danger' });
    expect(classificationLabel('EARLY_DEPARTURE')).toEqual({ text: 'Pulang Cepat', tone: 'warning' });
    expect(classificationLabel(null)).toEqual({ text: '—', tone: 'neutral' });
  });
});
