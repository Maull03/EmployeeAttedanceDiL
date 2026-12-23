import { useAuthStore } from '@/store/authStore';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, detail: string) {
    super(detail);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

export interface ApiRequestOptions extends Omit<RequestInit, 'headers'> {
  headers?: Record<string, string>;
  skipAuth?: boolean;
  skipUnauthorizedReset?: boolean;
}

const API_BASE = '/api/v1';

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { skipAuth = false, skipUnauthorizedReset = false, headers: customHeaders, body, ...rest } = options;
  const headers: Record<string, string> = {
    'X-Workstation-Client': 'web',
    ...customHeaders,
  };

  if (!(body instanceof FormData) && body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  if (!skipAuth) {
    const token = useAuthStore.getState().token;
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...rest,
    body,
    headers,
    credentials: 'same-origin',
  });

  if (!response.ok) {
    let code = 'HTTP_ERROR';
    let detail = `Permintaan gagal (${response.status})`;
    try {
      const parsed = (await response.json()) as { code?: unknown; detail?: unknown };
      if (typeof parsed.code === 'string') code = parsed.code;
      if (typeof parsed.detail === 'string') detail = parsed.detail;
    } catch {
      /* keep default message */
    }
    if (response.status === 401 && !skipUnauthorizedReset) {
      useAuthStore.getState().clearSession();
    }
    throw new ApiClientError(response.status, code, detail);
  }

  return (await response.json()) as T;
}

export async function downloadAuthenticatedCsv(path: string, fallbackName: string): Promise<void> {
  const token = useAuthStore.getState().token;
  const headers: Record<string, string> = { 'X-Workstation-Client': 'web' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method: 'GET',
    headers,
    credentials: 'same-origin',
  });

  if (!response.ok) {
    if (response.status === 401) {
      useAuthStore.getState().clearSession();
    }
    let detail = `Gagal mengunduh berkas (${response.status})`;
    try {
      const parsed = (await response.json()) as { detail?: unknown };
      if (typeof parsed.detail === 'string') detail = parsed.detail;
    } catch {
      /* ignore */
    }
    throw new ApiClientError(response.status, 'DOWNLOAD_FAILED', detail);
  }

  const disposition = response.headers.get('Content-Disposition') ?? '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const filename = match?.[1] ?? fallbackName;

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
