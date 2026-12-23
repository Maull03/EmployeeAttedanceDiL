export function getCurrentWibMonth(): string {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 7);
}

export function formatWibClock(date: Date): { time: string; date: string } {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const mm = String(wib.getUTCMinutes()).padStart(2, '0');
  const ss = String(wib.getUTCSeconds()).padStart(2, '0');
  const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  return {
    time: `${hh}:${mm}:${ss}`,
    date: `${days[wib.getUTCDay()]}, ${wib.getUTCDate()} ${months[wib.getUTCMonth()]} ${wib.getUTCFullYear()}`,
  };
}

export function formatIsoTimeWib(iso: string | null | undefined): string {
  if (!iso) return '—';
  const match = /T(\d{2}:\d{2}:\d{2})/.exec(iso);
  if (match) return `${match[1]} WIB`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${formatWibClock(d).time} WIB`;
}

export function formatIsoDateTimeWib(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const clk = formatWibClock(d);
  return `${clk.date} · ${clk.time}`;
}

export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return '—';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}j ${m}m` : `${m}m`;
}

export function classificationLabel(status: string | null | undefined): {
  text: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
} {
  if (status === 'ON_TIME') return { text: 'Tepat Waktu', tone: 'success' };
  if (status === 'LATE') return { text: 'Terlambat', tone: 'danger' };
  if (status === 'EARLY_DEPARTURE') return { text: 'Pulang Cepat', tone: 'warning' };
  return { text: '—', tone: 'neutral' };
}

export const FACE_REASON_LABEL: Record<string, string> = {
  NO_FACE: 'Wajah tidak terdeteksi',
  MULTIPLE_FACES: 'Lebih dari satu wajah',
  FACE_TOO_SMALL: 'Wajah terlalu kecil / jauh',
  IMAGE_BLURRY: 'Gambar terlalu buram',
};
