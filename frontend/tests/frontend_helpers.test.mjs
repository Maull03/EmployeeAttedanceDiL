import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatWIB,
  formatWIBClock,
  formatWIBShortDateTime,
  currentMonthWIB,
} from '../src/lib/time.ts';
import { REASON_MESSAGES, getReasonMessage } from '../src/constants/messages.ts';
import { getErrorMessage } from '../src/lib/errors.ts';
import {
  VERIFY_TIMEOUT_MS,
  createScanRequestId,
  formatVerifyError,
} from '../src/features/attendance/scanDiagnostics.ts';

test('WIB formatting converts UTC ISO strings to UTC+7 consistently', () => {
  // 2026-11-30T17:30:00Z -> 2026-12-01 00:30 WIB
  const iso = '2026-11-30T17:30:00Z';
  assert.equal(formatWIB(iso), '01 Des 2026 00:30');
  assert.equal(formatWIBClock(iso), '00:30');
  assert.equal(formatWIBShortDateTime(iso), '01/12 00:30');
  assert.equal(currentMonthWIB(new Date(iso)), '2026-12');

  // +07:00 input stays at the same WIB wall-clock time
  const wibIso = '2026-11-28T08:15:00+07:00';
  assert.equal(formatWIB(wibIso), '28 Nov 2026 08:15');
  assert.equal(formatWIBClock(wibIso), '08:15');
  assert.equal(formatWIBClock(null), '-');
});

test('REASON_MESSAGES covers every backend AttendanceReason', () => {
  const expectedReasons = [
    'LIVENESS_FAILED',
    'FACE_NOT_REGISTERED',
    'NO_FACE',
    'MULTIPLE_FACES',
    'FACE_INCONSISTENT',
    'CHALLENGE_EXPIRED',
    'VIDEO_INVALID',
    'ALREADY_CHECKED_IN',
    'ALREADY_CHECKED_OUT',
    'NOT_CHECKED_IN',
  ];
  for (const reason of expectedReasons) {
    assert.ok(reason in REASON_MESSAGES, `Missing reason mapping: ${reason}`);
    const msg = getReasonMessage(reason);
    assert.ok(msg.length > 0 && msg !== REASON_MESSAGES.DEFAULT);
  }
  assert.equal(getReasonMessage('UNKNOWN_CODE'), REASON_MESSAGES.DEFAULT);
});

test('getErrorMessage extracts FastAPI detail and fallbacks cleanly', () => {
  const axiosLikeError = {
    isAxiosError: true,
    message: 'Request failed with status code 403',
    response: {
      data: {
        detail: 'Device key salah. Periksa Pengaturan aplikasi.',
        code: 'DEVICE_KEY_INVALID',
      },
    },
  };
  assert.equal(
    getErrorMessage(axiosLikeError),
    'Device key salah. Periksa Pengaturan aplikasi.',
  );
  assert.equal(getErrorMessage(new Error('Network Error')), 'Network Error');
  assert.equal(getErrorMessage('Custom error'), 'Custom error');
  assert.equal(getErrorMessage(null), 'Terjadi kesalahan. Silakan coba lagi.');
});

test('scan timeout, request ID, and error classification handle disconnects', () => {
  assert.ok(VERIFY_TIMEOUT_MS >= 45_000);
  const id1 = createScanRequestId();
  const id2 = createScanRequestId();
  assert.ok(id1.startsWith('scan-'));
  assert.notEqual(id1, id2);

  assert.match(
    formatVerifyError({ code: 'ECONNABORTED' }, 'scan-t1'),
    /45 dtk.*scan-t1/,
  );
  assert.match(
    formatVerifyError({ code: 'ERR_NETWORK', message: 'Network Error' }, 'scan-n1'),
    /ERR_NETWORK.*scan-n1/,
  );
  assert.equal(
    formatVerifyError(
      { response: { data: { reason: 'LIVENESS_FAILED', detail: 'x' } } },
      'scan-r1',
      REASON_MESSAGES,
    ),
    REASON_MESSAGES.LIVENESS_FAILED,
  );
});

