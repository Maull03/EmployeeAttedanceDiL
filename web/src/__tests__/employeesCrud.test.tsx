import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EmployeesPage } from '@/pages/EmployeesPage';

const SAMPLE_EMPLOYEES = [
  {
    id: 1,
    employee_code: 'EMP001',
    full_name: 'Raka Pratama',
    position: 'Engineer',
    is_active: true,
    face_registered: true,
    face_samples: 5,
    created_at: '2026-12-01T08:00:00+00:00',
    updated_at: '2026-12-10T09:00:00+00:00',
  },
  {
    id: 2,
    employee_code: 'EMP004',
    full_name: 'Nadia Kusuma',
    position: 'Analyst',
    is_active: false,
    face_registered: false,
    face_samples: 0,
    created_at: '2026-12-02T08:00:00+00:00',
    updated_at: '2026-12-12T09:00:00+00:00',
  },
];

function okJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderEmployees() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/admin/employees']}>
        <EmployeesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('EmployeesPage full CRUD and auto-ID', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('loads auto-ID EMP005 and omits employee_code when submitting in auto mode', async () => {
    const capture: { method?: string; body?: Record<string, unknown> } = {};
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/employees/next-code')) {
        return Promise.resolve(okJson({ employee_code: 'EMP005' }));
      }
      if (url.endsWith('/employees') && method === 'POST') {
        capture.method = method;
        capture.body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return Promise.resolve(
          okJson(
            {
              id: 3,
              employee_code: 'EMP005',
              full_name: 'Budi Baru',
              position: 'Technician',
              is_active: true,
              face_registered: false,
              face_samples: 0,
            },
            201,
          ),
        );
      }
      if (url.includes('/employees')) {
        return Promise.resolve(okJson(SAMPLE_EMPLOYEES));
      }
      return Promise.reject(new Error(`Unexpected fetch: ${method} ${url}`));
    });

    renderEmployees();
    await waitFor(() => expect(screen.getByText('Raka Pratama')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Tambah Karyawan/i }));
    await waitFor(() => expect(screen.getByDisplayValue('EMP005')).toBeInTheDocument());
    expect(screen.getByLabelText('Kode Karyawan')).toHaveAttribute('readonly');

    fireEvent.change(screen.getByLabelText('Nama Lengkap'), { target: { value: 'Budi Baru' } });
    fireEvent.change(screen.getByLabelText('Jabatan (opsional)'), { target: { value: 'Technician' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));

    await waitFor(() => expect(capture.method).toBe('POST'));
    expect(capture.body).toEqual({ full_name: 'Budi Baru', position: 'Technician' });
    expect('employee_code' in (capture.body ?? {})).toBe(false);
  });

  it('allows switching to manual employee code entry', async () => {
    const capture: { body?: Record<string, unknown> } = {};
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/employees/next-code')) {
        return Promise.resolve(okJson({ employee_code: 'EMP005' }));
      }
      if (url.endsWith('/employees') && method === 'POST') {
        capture.body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return Promise.resolve(okJson({ ...SAMPLE_EMPLOYEES[0], id: 4, employee_code: 'EMP900' }, 201));
      }
      return Promise.resolve(okJson(SAMPLE_EMPLOYEES));
    });

    renderEmployees();
    await waitFor(() => expect(screen.getByText('Raka Pratama')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Tambah Karyawan/i }));
    fireEvent.click(screen.getByLabelText('ID otomatis'));
    fireEvent.change(screen.getByLabelText('Kode Karyawan'), { target: { value: 'EMP900' } });
    fireEvent.change(screen.getByLabelText('Nama Lengkap'), { target: { value: 'Manual User' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));

    await waitFor(() => expect(capture.body?.employee_code).toBe('EMP900'));
  });

  it('opens Detail modal with registered face poses and supports Edit PATCH', async () => {
    const capture: { patchUrl?: string; patchBody?: Record<string, unknown> } = {};
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/employees/1/face')) {
        return Promise.resolve(
          okJson({
            count: 5,
            updated_at: '2026-12-10T09:00:00+00:00',
            poses: ['front', 'left', 'right', 'up', 'down'],
          }),
        );
      }
      if (url.endsWith('/employees/1') && method === 'PATCH') {
        capture.patchUrl = url;
        capture.patchBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return Promise.resolve(okJson({ ...SAMPLE_EMPLOYEES[0], full_name: 'Raka Updated', is_active: false }));
      }
      return Promise.resolve(okJson(SAMPLE_EMPLOYEES));
    });

    renderEmployees();
    await waitFor(() => expect(screen.getByText('Raka Pratama')).toBeInTheDocument());

    fireEvent.click(screen.getAllByRole('button', { name: /Detail/i })[0]);
    await waitFor(() => {
      expect(screen.getByText('Detail Karyawan')).toBeInTheDocument();
      expect(screen.getByText('Depan')).toBeInTheDocument();
      expect(screen.getByText('Bawah')).toBeInTheDocument();
    });

    const editBtns = screen.getAllByRole('button', { name: 'Edit' });
    fireEvent.click(editBtns[editBtns.length - 1]);
    await waitFor(() => expect(screen.getByText('Edit Karyawan')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Nama Lengkap'), { target: { value: 'Raka Updated' } });
    fireEvent.click(screen.getByLabelText('Status Aktif'));
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));

    await waitFor(() => expect(capture.patchUrl).toContain('/employees/1'));
    expect(capture.patchBody).toEqual({
      employee_code: 'EMP001',
      full_name: 'Raka Updated',
      position: 'Engineer',
      is_active: false,
    });
  });

  it('confirms permanent delete via DELETE /employees/:id?permanent=true', async () => {
    const capture: { deletedUrl?: string; method?: string } = {};
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (method === 'DELETE') {
        capture.deletedUrl = url;
        capture.method = method;
        return Promise.resolve(okJson(SAMPLE_EMPLOYEES[0]));
      }
      return Promise.resolve(okJson(SAMPLE_EMPLOYEES));
    });

    renderEmployees();
    await waitFor(() => expect(screen.getByText('Raka Pratama')).toBeInTheDocument());

    fireEvent.click(screen.getAllByRole('button', { name: /^Hapus$/i })[0]);
    await waitFor(() => expect(screen.getByText('Hapus Karyawan Permanen?')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Hapus Permanen/i }));

    await waitFor(() => expect(capture.method).toBe('DELETE'));
    expect(capture.deletedUrl).toContain('/employees/1?permanent=true');
  });
});
