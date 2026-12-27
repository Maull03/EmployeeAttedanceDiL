import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UseWorkstationCameraResult } from '@/features/camera/useWorkstationCamera';
import type { ActiveRecordingHandle } from '@/features/camera/mediaRecorder';
import { KioskPage } from '@/pages/KioskPage';

const mockUseWorkstationCamera = vi.fn<() => UseWorkstationCameraResult>();
const mockStartVideoRecording = vi.fn<
  () => ActiveRecordingHandle
>();

vi.mock('@/features/camera/useWorkstationCamera', () => ({
  useWorkstationCamera: () => mockUseWorkstationCamera(),
}));

vi.mock('@/features/camera/mediaRecorder', () => ({
  startVideoRecording: (...args: unknown[]) => {
    void args;
    return mockStartVideoRecording();
  },
}));

function makeCamera(
  overrides: Partial<UseWorkstationCameraResult> = {},
): UseWorkstationCameraResult {
  return {
    status: 'ready',
    errorMessage: null,
    devices: [
      {
        deviceId: 'logi-1',
        kind: 'videoinput',
        label: 'Logitech C920 HD Pro Webcam',
        groupId: 'g1',
        toJSON: () => ({}),
      } as MediaDeviceInfo,
    ],
    selectedDevice: {
      deviceId: 'logi-1',
      kind: 'videoinput',
      label: 'Logitech C920 HD Pro Webcam',
      groupId: 'g1',
      toJSON: () => ({}),
    } as MediaDeviceInfo,
    isLogitech: true,
    multipleLogitechChoices: [],
    stream: {} as MediaStream,
    videoRef: { current: null },
    activateCamera: vi.fn().mockResolvedValue(undefined),
    selectDevice: vi.fn().mockResolvedValue(undefined),
    stopCamera: vi.fn(),
    setRecordingActive: vi.fn(),
    captureJpegFrame: vi.fn().mockResolvedValue(null),
    ...overrides,
  };
}

function renderKiosk(props?: {
  prepareSeconds?: number;
  resultAutoCloseSeconds?: number;
  showReleaseBanner?: boolean;
}) {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/kiosk']}>
        <KioskPage {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function okJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Web Kiosk Redesign (feat/ui-redesign visual parity & 11-state UX)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockUseWorkstationCamera.mockReturnValue(makeCamera());
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders brand header, server connected pill, schedule, KPI tiles, and release warning', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/workstation/status')) {
        return Promise.resolve(
          okJson({
            kiosk_authorized: true,
            session_id: 'sess-1',
            workstation_label: 'Lobby PC-01',
            expires_at: '2026-12-23T23:59:59+07:00',
            face_verification_release_approved: false,
            work_schedule: {
              timezone: 'Asia/Jakarta',
              work_start_time: '08:00',
              work_end_time: '15:30',
            },
          }),
        );
      }
      if (url.includes('/attendance/today')) {
        return Promise.resolve(
          okJson([
            {
              employee_id: 1,
              full_name: 'Budi Santoso',
              employee_code: 'EMP-001',
              work_date: '2026-12-23',
              check_in_at: '2026-12-23T07:55:00+07:00',
              check_out_at: '2026-12-23T15:35:00+07:00',
              check_in_status: 'ON_TIME',
              check_out_status: 'ON_TIME',
            },
            {
              employee_id: 2,
              full_name: 'Siti Rahma',
              employee_code: 'EMP-002',
              work_date: '2026-12-23',
              check_in_at: '2026-12-23T08:12:00+07:00',
              check_out_at: null,
              check_in_status: 'LATE',
              check_out_status: null,
            },
            {
              employee_id: 3,
              full_name: 'Andi Wijaya',
              employee_code: 'EMP-003',
              work_date: '2026-12-23',
              check_in_at: null,
              check_out_at: null,
              check_in_status: null,
              check_out_status: null,
            },
          ]),
        );
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    renderKiosk();

    expect(screen.getByText('PT Hadi Scada Inovasindo')).toBeInTheDocument();
    expect(screen.getByAltText('Logo PT Hadi Scada Inovasindo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Admin/i })).toHaveAttribute('href', '/admin/login');

    await waitFor(() => {
      expect(screen.getByText('Server terhubung')).toBeInTheDocument();
      expect(screen.getByTestId('kpi-checked-in')).toHaveTextContent('2');
      expect(screen.getByTestId('kpi-checked-out')).toHaveTextContent('1');
      expect(screen.getByTestId('kpi-not-checked-in')).toHaveTextContent('1');
    });

    expect(screen.getByText('08:00 – 15:30 WIB')).toBeInTheDocument();
    expect(screen.queryByTestId('kiosk-release-warning')).not.toBeInTheDocument();
    expect(screen.getByText(/Logitech Terdeteksi/i)).toBeInTheDocument();

    // Toggle Masuk / Pulang
    const pulangTab = screen.getByRole('tab', { name: /Pulang/i });
    fireEvent.click(pulangTab);
    expect(pulangTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(/Absen Pulang/i, { selector: '.kiosk-scan-cta-sub' })).toBeInTheDocument();

    // Banner remains preserved when explicitly enabled
    renderKiosk({ showReleaseBanner: true });
    await waitFor(() => {
      expect(screen.getByTestId('kiosk-release-warning')).toBeInTheDocument();
    });
  });

  it('shows server offline pill and disables scan CTA when backend is unreachable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network down'));

    renderKiosk();

    await waitFor(
      () => {
        expect(screen.getByText('Server tidak terhubung')).toBeInTheDocument();
      },
      { timeout: 3000 },
    );

    const button = screen.getByRole('button', { name: /Server Tidak Tersedia/i });
    expect(button).toBeDisabled();
    expect(
      screen.getByText(/Pastikan server lokal menyala di komputer workstation ini/i),
    ).toBeInTheDocument();
  });

  it('renders camera permission prompt and error recovery CTAs', async () => {
    const activateCamera = vi.fn().mockResolvedValue(undefined);
    mockUseWorkstationCamera.mockReturnValue(
      makeCamera({
        status: 'prompt_needed',
        stream: null,
        selectedDevice: null,
        isLogitech: false,
        devices: [],
        activateCamera,
      }),
    );

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      okJson({
        kiosk_authorized: false,
        session_id: null,
        workstation_label: null,
        expires_at: null,
        face_verification_release_approved: false,
        work_schedule: { timezone: 'Asia/Jakarta', work_start_time: '08:00', work_end_time: '15:30' },
      }),
    );

    const { rerender } = renderKiosk();

    expect(screen.getByText('Izin Kamera Diperlukan')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Aktifkan Kamera/i }));
    expect(activateCamera).toHaveBeenCalledTimes(1);

    mockUseWorkstationCamera.mockReturnValue(
      makeCamera({
        status: 'permission_denied',
        stream: null,
        selectedDevice: null,
        isLogitech: false,
        devices: [],
        errorMessage: 'Izin kamera ditolak oleh browser.',
        activateCamera,
      }),
    );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    rerender(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/kiosk']}>
          <KioskPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByText('Izin Kamera Ditolak')).toBeInTheDocument();
    expect(screen.getByText('Izin kamera ditolak oleh browser.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Coba Lagi/i }));
    expect(activateCamera).toHaveBeenCalledTimes(2);
  });

  it('shows multi-Logitech selector when more than one Logitech camera is attached', async () => {
    const selectDevice = vi.fn().mockResolvedValue(undefined);
    const camA = {
      deviceId: 'logi-a',
      kind: 'videoinput',
      label: 'Logitech C920',
      groupId: 'g1',
      toJSON: () => ({}),
    } as MediaDeviceInfo;
    const camB = {
      deviceId: 'logi-b',
      kind: 'videoinput',
      label: 'Logitech Brio 4K',
      groupId: 'g2',
      toJSON: () => ({}),
    } as MediaDeviceInfo;

    mockUseWorkstationCamera.mockReturnValue(
      makeCamera({
        devices: [camA, camB],
        selectedDevice: camA,
        multipleLogitechChoices: [camA, camB],
        selectDevice,
      }),
    );

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      okJson({
        kiosk_authorized: true,
        session_id: 's1',
        workstation_label: 'PC-01',
        expires_at: '2026-12-23T23:59:59+07:00',
        face_verification_release_approved: false,
        work_schedule: { timezone: 'Asia/Jakarta', work_start_time: '08:00', work_end_time: '15:30' },
      }),
    );

    renderKiosk();

    await waitFor(() => {
      expect(
        screen.getByText(/Beberapa kamera Logitech terdeteksi/i),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Logitech Brio 4K' }));
    expect(selectDevice).toHaveBeenCalledWith('logi-b');
  });

  it('completes challenge -> prepare -> recording -> verify (dry_run=true) -> accepted result flow', async () => {
    const clipBox: {
      resolve:
        | ((clip: { file: File; mimeType: string; durationMs: number; sizeBytes: number }) => void)
        | null;
    } = { resolve: null };
    mockStartVideoRecording.mockImplementation(() => ({
      promise: new Promise((resolve) => {
        clipBox.resolve = resolve;
      }),
      cancel: vi.fn(),
      stopEarly: vi.fn(),
    }));

    const capture: { body: FormData | null } = { body: null };

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes('/workstation/status')) {
        return Promise.resolve(
          okJson({
            kiosk_authorized: true,
            session_id: 's1',
            workstation_label: 'PC-01',
            expires_at: '2026-12-23T23:59:59+07:00',
            face_verification_release_approved: false,
            work_schedule: { timezone: 'Asia/Jakarta', work_start_time: '08:00', work_end_time: '15:30' },
          }),
        );
      }
      if (url.includes('/attendance/today')) {
        return Promise.resolve(okJson([]));
      }
      if (url.includes('/attendance/challenge')) {
        return Promise.resolve(
          okJson({
            challenge_id: 'ch-123',
            kind: 'blink',
            sequence: null,
            instruction: 'Kedipkan mata Anda 2 kali',
            window_seconds: 5,
            expires_at: '2026-12-23T12:00:30+07:00',
          }),
        );
      }
      if (url.includes('/attendance/verify')) {
        capture.body = init?.body instanceof FormData ? init.body : null;
        return Promise.resolve(
          okJson({
            status: 'accepted',
            reason: null,
            message: 'Absensi berhasil',
            employee: {
              id: 7,
              full_name: 'Raka Pratama',
              employee_code: 'EMP-007',
            },
            attendance: {
              type: 'check_in',
              at: '2026-12-23T07:58:00+07:00',
              work_date: '2026-12-23',
              classification: 'ON_TIME',
              check_in_status: 'ON_TIME',
              check_out_status: null,
            },
            debug: null,
          }),
        );
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    renderKiosk({ prepareSeconds: 1, resultAutoCloseSeconds: 10 });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Mulai Pindai/i })).toBeEnabled();
    });

    fireEvent.click(screen.getByRole('button', { name: /Mulai Pindai/i }));

    await waitFor(() => {
      expect(screen.getByTestId('prepare-banner')).toBeInTheDocument();
      expect(screen.getByText('Kedipkan mata Anda 2 kali')).toBeInTheDocument();
      expect(screen.getByText('Bersiap…')).toBeInTheDocument();
    });

    // Wait for 1-second prepare countdown to transition into recording
    await waitFor(
      () => {
        expect(screen.getByTestId('challenge-banner')).toBeInTheDocument();
        expect(screen.getByText('Merekam')).toBeInTheDocument();
      },
      { timeout: 2500 },
    );

    // Complete recorded video clip
    clipBox.resolve?.({
      file: new File([new Uint8Array(2048)], 'scan.webm', { type: 'video/webm' }),
      mimeType: 'video/webm',
      durationMs: 5000,
      sizeBytes: 2048,
    });

    await waitFor(() => {
      expect(screen.getByTestId('verify-result')).toBeInTheDocument();
      expect(screen.getByText('Verifikasi Uji Coba Berhasil')).toBeInTheDocument();
      expect(screen.getByTestId('result-dry-run-badge')).toBeInTheDocument();
      expect(screen.getByText('Raka Pratama')).toBeInTheDocument();
      expect(screen.getByText('EMP-007')).toBeInTheDocument();
      expect(screen.getByText('Tepat Waktu')).toBeInTheDocument();
      expect(screen.getByText('07:58:00 WIB')).toBeInTheDocument();
    });

    expect(capture.body).toBeInstanceOf(FormData);
    expect(capture.body?.get('challenge_id')).toBe('ch-123');
    expect(capture.body?.get('dry_run')).toBe('true');

    // Return to ready state
    fireEvent.click(screen.getByRole('button', { name: /Selesai/i }));
    await waitFor(() => {
      expect(screen.queryByTestId('verify-result')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Mulai Pindai/i })).toBeEnabled();
    });
  });

  it('displays Indonesian rejection reason for unknown face and failed liveness', async () => {
    for (const [reason, expectedText] of [
      ['FACE_NOT_REGISTERED', 'Wajah belum terdaftar'],
      ['LIVENESS_FAILED', 'Deteksi keaktifan gagal'],
    ] as const) {
      mockStartVideoRecording.mockReturnValue({
        promise: Promise.resolve({
          file: new File([new Uint8Array(2048)], 'scan.webm', { type: 'video/webm' }),
          mimeType: 'video/webm',
          durationMs: 5000,
          sizeBytes: 2048,
        }),
        cancel: vi.fn(),
        stopEarly: vi.fn(),
      });

      vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
        const url = String(input);
        if (url.includes('/workstation/status')) {
          return Promise.resolve(
            okJson({
              kiosk_authorized: true,
              session_id: 's1',
              workstation_label: 'PC-01',
              expires_at: '2026-12-23T23:59:59+07:00',
              face_verification_release_approved: false,
              work_schedule: {
                timezone: 'Asia/Jakarta',
                work_start_time: '08:00',
                work_end_time: '15:30',
              },
            }),
          );
        }
        if (url.includes('/attendance/today')) {
          return Promise.resolve(okJson([]));
        }
        if (url.includes('/attendance/challenge')) {
          return Promise.resolve(
            okJson({
              challenge_id: 'ch-rej',
              kind: 'turn',
              sequence: ['left', 'right'],
              instruction: 'Toleh ke kiri lalu ke kanan',
              window_seconds: 5,
              expires_at: '2026-12-23T12:00:30+07:00',
            }),
          );
        }
        if (url.includes('/attendance/verify')) {
          return Promise.resolve(
            okJson({
              status: 'rejected',
              reason,
              message: 'Rejected by backend',
              employee: null,
              attendance: null,
              debug: null,
            }),
          );
        }
        return Promise.reject(new Error(`Unexpected fetch: ${url}`));
      });

      const { unmount } = renderKiosk({ prepareSeconds: 0, resultAutoCloseSeconds: 10 });

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Mulai Pindai/i })).toBeEnabled();
      });

      fireEvent.click(screen.getByRole('button', { name: /Mulai Pindai/i }));

      await waitFor(() => {
        expect(screen.getByTestId('verify-result')).toBeInTheDocument();
        expect(screen.getByText('Absensi Ditolak')).toBeInTheDocument();
        expect(screen.getByText(new RegExp(expectedText, 'i'))).toBeInTheDocument();
      });

      unmount();
    }
  });

  it('submits dry_run=false and displays operational Absensi Berhasil when release gate is approved', async () => {
    mockStartVideoRecording.mockReturnValue({
      promise: Promise.resolve({
        file: new File([new Uint8Array(2048)], 'scan.webm', { type: 'video/webm' }),
        mimeType: 'video/webm',
        durationMs: 5000,
        sizeBytes: 2048,
      }),
      cancel: vi.fn(),
      stopEarly: vi.fn(),
    });

    const capture: { body: FormData | null; todayCalls: number } = { body: null, todayCalls: 0 };

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes('/workstation/status')) {
        return Promise.resolve(
          okJson({
            kiosk_authorized: true,
            session_id: 's1',
            workstation_label: 'PC-01',
            expires_at: '2026-12-24T23:59:59+07:00',
            face_verification_release_approved: true,
            work_schedule: { timezone: 'Asia/Jakarta', work_start_time: '08:00', work_end_time: '15:30' },
          }),
        );
      }
      if (url.includes('/attendance/today')) {
        capture.todayCalls += 1;
        return Promise.resolve(okJson([]));
      }
      if (url.includes('/attendance/challenge')) {
        return Promise.resolve(
          okJson({
            challenge_id: 'ch-op',
            kind: 'blink',
            sequence: null,
            instruction: 'Silakan berkedip',
            window_seconds: 5,
            expires_at: '2026-12-24T12:00:30+07:00',
          }),
        );
      }
      if (url.includes('/attendance/verify')) {
        capture.body = init?.body instanceof FormData ? init.body : null;
        return Promise.resolve(
          okJson({
            status: 'accepted',
            reason: null,
            message: 'Absen masuk berhasil',
            employee: { id: 6, full_name: 'Pegawai Baru', employee_code: 'EMP-006' },
            attendance: {
              type: 'check_in',
              at: '2026-12-24T07:55:00+07:00',
              work_date: '2026-12-24',
              classification: 'ON_TIME',
              check_in_status: 'ON_TIME',
              check_out_status: null,
            },
            debug: null,
          }),
        );
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    renderKiosk({ prepareSeconds: 0, resultAutoCloseSeconds: 10 });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Mulai Pindai/i })).toBeEnabled();
    });

    const initialTodayCalls = capture.todayCalls;
    fireEvent.click(screen.getByRole('button', { name: /Mulai Pindai/i }));

    await waitFor(() => {
      expect(screen.getByTestId('verify-result')).toBeInTheDocument();
      expect(screen.getByText('Absensi Berhasil')).toBeInTheDocument();
    });

    expect(capture.body?.get('dry_run')).toBe('false');
    expect(screen.queryByTestId('result-dry-run-badge')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(capture.todayCalls).toBeGreaterThan(initialTodayCalls);
    });
  });
});
