import { parseISO } from 'date-fns';

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Format ISO string ke format tampilan WIB (UTC+7) secara independen
 * dari timezone perangkat Android.
 *
 * Output contoh: "17 Nov 2026 09:30"
 */
export function formatWIB(isoString: string): string {
  const date = parseISO(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }

  const wib = new Date(date.getTime() + WIB_OFFSET_MS);

  const day = String(wib.getUTCDate()).padStart(2, '0');
  const month = MONTHS_SHORT[wib.getUTCMonth()];
  const year = wib.getUTCFullYear();
  const hours = String(wib.getUTCHours()).padStart(2, '0');
  const minutes = String(wib.getUTCMinutes()).padStart(2, '0');

  return `${day} ${month} ${year} ${hours}:${minutes}`;
}

/** Format ISO string ke jam HH:mm WIB (atau '-' bila kosong). */
export function formatWIBClock(isoString: string | null): string {
  if (!isoString) return '-';
  const date = parseISO(isoString);
  if (Number.isNaN(date.getTime())) {
    return '-';
  }
  const wib = new Date(date.getTime() + WIB_OFFSET_MS);
  const hours = String(wib.getUTCHours()).padStart(2, '0');
  const minutes = String(wib.getUTCMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/** Format ISO string ke DD/MM HH:mm WIB. */
export function formatWIBShortDateTime(isoString: string): string {
  const date = parseISO(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  const wib = new Date(date.getTime() + WIB_OFFSET_MS);
  const day = String(wib.getUTCDate()).padStart(2, '0');
  const month = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const hours = String(wib.getUTCHours()).padStart(2, '0');
  const minutes = String(wib.getUTCMinutes()).padStart(2, '0');
  return `${day}/${month} ${hours}:${minutes}`;
}

/** Kembalikan bulan berjalan dalam zona WIB sebagai 'YYYY-MM'. */
export function currentMonthWIB(now: Date = new Date()): string {
  const wib = new Date(now.getTime() + WIB_OFFSET_MS);
  const year = wib.getUTCFullYear();
  const month = String(wib.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}
