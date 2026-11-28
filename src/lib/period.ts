// BR-02 & BR-03: zona waktu rumah tangga & bulan siklus.
export const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export interface LocalParts { y: number; m: number; d: number; h: number; mi: number; s: number }

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    fmtCache.set(tz, f);
  }
  return f;
}

/** Offset zona (ms) pada suatu instant UTC. */
export function tzOffsetMs(utcMs: number, tz: string): number {
  const p = toLocalParts(utcMs, tz);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(utcMs / 1000) * 1000;
}

export function toLocalParts(utc: number | string | Date, tz: string): LocalParts {
  const ms = typeof utc === 'number' ? utc : new Date(utc).getTime();
  const parts = formatter(tz).formatToParts(new Date(ms));
  const g = (t: string) => Number(parts.find((x) => x.type === t)?.value);
  return { y: g('year'), m: g('month'), d: g('day'), h: g('hour'), mi: g('minute'), s: g('second') };
}

/** Waktu lokal (zona tz) → ISO UTC. */
export function localToUtcIso(p: LocalParts, tz: string): string {
  const guess = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
  let utc = guess - tzOffsetMs(guess, tz);
  utc = guess - tzOffsetMs(utc, tz); // koreksi di sekitar pergantian DST
  return new Date(utc).toISOString();
}

export const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (p: { y: number; m: number; d: number }) => `${p.y}-${pad(p.m)}-${pad(p.d)}`;

/** Label bulan siklus 'YYYY-MM' untuk tanggal lokal (rumus Excel DATE(Y, M + (S>1 && D>=S), 1)). */
export function cyclePeriodOfLocal(y: number, m: number, d: number, startDay: number): string {
  if (startDay > 1 && d >= startDay) { m += 1; if (m === 13) { m = 1; y += 1; } }
  return `${y}-${pad(m)}`;
}

export function cyclePeriod(utc: string | number | Date, startDay: number, tz: string): string {
  const p = toLocalParts(utc, tz);
  return cyclePeriodOfLocal(p.y, p.m, p.d, startDay);
}

const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Rentang tanggal lokal [start, end] (YYYY-MM-DD) untuk label 'YYYY-MM'. */
export function cycleRange(period: string, startDay: number): { start: string; end: string } {
  const [y, m] = period.split('-').map(Number);
  if (startDay <= 1) return { start: `${period}-01`, end: `${period}-${pad(daysInMonth(y, m))}` };
  const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
  return { start: `${py}-${pad(pm)}-${pad(startDay)}`, end: `${y}-${pad(m)}-${pad(startDay - 1)}` };
}

export const shiftPeriod = (period: string, k: number) => {
  const [y, m] = period.split('-').map(Number);
  const t = y * 12 + (m - 1) + k;
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
};

export const periodLabel = (period: string) => {
  const [y, m] = period.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};

export const shortDate = (iso: string) => `${Number(iso.slice(8, 10))} ${MON[Number(iso.slice(5, 7)) - 1]}`;
export const rangeLabel = (period: string, startDay: number) => {
  const r = cycleRange(period, startDay);
  return `${shortDate(r.start)} – ${shortDate(r.end)}`;
};

export const dayName = (isoDate: string) => DAYS[new Date(`${isoDate}T00:00:00Z`).getUTCDay()];
export const dayLabel = (isoDate: string) => `${dayName(isoDate)}, ${shortDate(isoDate)}`;

/** Selisih hari kalender a→b (YYYY-MM-DD), inklusif bila inclusive=true. */
export function daysBetween(a: string, b: string, inclusive = false) {
  const d = (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000;
  return Math.round(d) + (inclusive ? 1 : 0);
}

export function addMonthsIso(iso: string, k: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const t = y * 12 + (m - 1) + k;
  const ny = Math.floor(t / 12), nm = (t % 12) + 1;
  return `${ny}-${pad(nm)}-${pad(Math.min(d, daysInMonth(ny, nm)))}`;
}
export function addDaysIso(iso: string, k: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10);
}

/** Excel serial (waktu lokal) ⇄ bagian lokal. */
export function excelSerialToLocal(serial: number): LocalParts {
  const ms = Math.round((serial - 25569) * 86_400_000);
  const dt = new Date(ms);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), h: dt.getUTCHours(), mi: dt.getUTCMinutes(), s: dt.getUTCSeconds() };
}
export function localToExcelSerial(p: LocalParts, ms = 0): number {
  return (Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) + ms) / 86_400_000 + 25569;
}

export const todayLocal = (tz: string) => ymd(toLocalParts(Date.now(), tz));
