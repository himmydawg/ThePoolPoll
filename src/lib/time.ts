export const TZ = 'America/New_York';

const ymdFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

/** Whole days since 1970-01-01 of the Eastern-time calendar date of an instant. */
export function etDay(iso: string | number): number {
  const [y, m, d] = ymdFmt.format(new Date(iso)).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 864e5);
}

function nthSunday(year: number, month: number, n: number): number {
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
  return 1 + ((7 - first) % 7) + (n - 1) * 7;
}

/** US daylight saving: second Sunday of March to first Sunday of November. */
export function isUsDst(year: number, month: number, day: number): boolean {
  if (month < 2 || month > 10) return false;
  if (month > 2 && month < 10) return true;
  if (month === 2) return day >= nthSunday(year, 2, 2);
  return day < nthSunday(year, 10, 1);
}

/** Converts an Eastern wall-clock time like "7:30 PM" on a UTC calendar day number to an ISO instant. */
export function etToIso(dayNumber: number, time: string): string {
  const d = new Date(dayNumber * 864e5);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const dd = d.getUTCDate();
  const [hm, ap] = time.split(' ');
  let [h] = hm.split(':').map(Number);
  const mi = Number(hm.split(':')[1]);
  if (ap === 'PM' && h !== 12) h += 12;
  if (ap === 'AM' && h === 12) h = 0;
  const offset = isUsDst(y, m, dd) ? 4 : 5;
  return new Date(Date.UTC(y, m, dd, h + offset, mi)).toISOString();
}

export const dayNumber = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 864e5);
};

export function fmtDate(iso: string | number, opts: Intl.DateTimeFormatOptions = {}): string {
  return new Date(iso).toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', ...opts });
}

export function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
}
