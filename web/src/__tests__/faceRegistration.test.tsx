import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FaceRegistrationPage } from '@/pages/FaceRegistrationPage';

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/admin/employees/1/face']}>
        <Routes>
          <Route path="/admin/employees/:id/face" element={<FaceRegistrationPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('FaceRegistrationPage delete confirmation (BUG-04 regression)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: undefined,
    });
  });

  it('opens confirmation modal before deleting and cancels without calling DELETE', async () => {
    const user = userEvent.setup();
    let deleteCalls = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (url.endsWith('/employees?active=true')) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: 1,
                employee_code: 'EMP001',
                full_name: 'Budi Santoso',
                position: 'Teknisi',
                is_active: true,
                face_registered: true,
                face_samples: 5,
                created_at: '2027-01-01T00:00:00+00:00',
                updated_at: '2027-01-01T00:00:00+00:00',
              },
            ]),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url.endsWith('/employees/1/face') && method === 'GET') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              count: deleteCalls > 0 ? 0 : 5,
              updated_at: '2027-01-01T00:00:00+00:00',
              poses: deleteCalls > 0 ? [] : ['front', 'left', 'right', 'up', 'down'],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url.endsWith('/employees/1/face') && method === 'DELETE') {
        deleteCalls += 1;
        return Promise.resolve(
          new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });

    renderPage();

    const deleteTrigger = await screen.findByRole('button', { name: /Hapus \(5\)/i });
    await user.click(deleteTrigger);

    // Dialog must appear without immediately firing DELETE
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Hapus Data Wajah Karyawan\?/i)).toBeInTheDocument();
    expect(deleteCalls).toBe(0);

    // Cancel closes dialog and leaves embeddings untouched
    await user.click(screen.getByRole('button', { name: /^Batal$/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(deleteCalls).toBe(0);

    // Confirm triggers DELETE exactly once and displays feedback
    await user.click(deleteTrigger);
    await user.click(screen.getByRole('button', { name: /Ya, Hapus Data Wajah/i }));

    await waitFor(() => expect(deleteCalls).toBe(1));
    expect(
      await screen.findByText(/Seluruh embedding wajah karyawan telah dihapus\./i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
