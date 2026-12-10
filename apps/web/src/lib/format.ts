const relative = new Intl.RelativeTimeFormat('id', { numeric: 'auto' });
const timeFmt = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const dateTimeFmt = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

/** "baru saja", "3 menit yang lalu", dst. */
export function timeAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return 'belum pernah';
  const diffS = Math.round((Date.parse(iso) - now) / 1000);
  const abs = Math.abs(diffS);
  if (abs < 30) return 'baru saja';
  if (abs < 3600) return relative.format(Math.round(diffS / 60), 'minute');
  if (abs < 86_400) return relative.format(Math.round(diffS / 3600), 'hour');
  return relative.format(Math.round(diffS / 86_400), 'day');
}

const hourMinuteFmt = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' });

/** "10.32" */
export function formatHourMinute(iso: string | number): string {
  return hourMinuteFmt.format(new Date(iso));
}

export function formatTime(iso: string | number): string {
  return timeFmt.format(new Date(iso));
}

export function formatDateTime(iso: string | number): string {
  return dateTimeFmt.format(new Date(iso));
}

/** m/s → "24 km/j"; null → "—". */
export function formatSpeed(mps: number | null): string {
  return mps === null ? '—' : `${Math.round(mps * 3.6)} km/j`;
}

export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`;
}

export function formatDuration(ms: number): string {
  const totalMin = Math.round(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h} j ${m} mnt` : `${m} mnt`;
}

/** Tanggal lokal YYYY-MM-DD (nilai input type=date). */
export function localDateString(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
