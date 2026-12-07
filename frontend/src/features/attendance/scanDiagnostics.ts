import type { AttendanceReason } from '@/api/types';

/** Timeout upload + inferensi CPU (45s dari baseline A12 ~4s + upload Wi-Fi/margin). */
export const VERIFY_TIMEOUT_MS = 45_000;

export function createScanRequestId(): string {
  const ts = Date.now().toString(36);
  const rnd = Math.random().toString(36).slice(2, 8);
  return `scan-${ts}-${rnd}`;
}

export interface ScanErrorInput {
  code?: string;
  message?: string;
  response?: {
    status?: number;
    data?: {
      reason?: AttendanceReason;
      detail?: string;
    };
  };
}

/** Klasifikasikan error HTTP/timeout/network menjadi pesan terstruktur dengan requestId. */
export function formatVerifyError(
  err: unknown,
  reqId: string,
  reasonMessages: Record<string, string> = {},
): string {
  const axErr = (err ?? {}) as ScanErrorInput;
  const respData = axErr.response?.data;
  const reason = respData?.reason;
  const detail = respData?.detail;

  if (reason) {
    return reasonMessages[reason] ?? detail ?? 'Verifikasi gagal. Silakan ulangi.';
  }
  if (detail) {
    return detail;
  }
  if (axErr.code === 'ECONNABORTED') {
    return `Waktu tunggu server habis (${Math.round(VERIFY_TIMEOUT_MS / 1000)} dtk). [${reqId}]`;
  }
  const errTag = axErr.code ? ` (${axErr.code})` : '';
  return `Koneksi ke server terputus${errTag}. Periksa jaringan. [${reqId}]`;
}
