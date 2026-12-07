/** Small, locale-independent formatters (24-hour clock, the way the logs read on the phone). */

const pad = (n: number) => String(n).padStart(2, '0');

export function clock(t: number, seconds = true): string {
  const d = new Date(t);
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return seconds ? `${hm}:${pad(d.getSeconds())}` : hm;
}

export function dateTime(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${clock(t, false)}`;
}

/** 0 → "0 min", 90s → "1.5 min", 75 min → "1 h 15 min". */
export function minutes(ms: number): string {
  const m = ms / 60_000;
  if (m < 10) return `${Math.round(m * 10) / 10} min`;
  if (m < 60) return `${Math.round(m)} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${Math.round(m - h * 60)} min`;
}

/** "com.spotlightsix.zentimerlite2/.MainActivity" style short class names. */
export function shortClass(pkg: string, cls: string): string {
  return cls.startsWith(pkg) ? cls.slice(pkg.length) : cls;
}

/** Countdown "4:05" / "1:02:03". */
export function countdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = pad(s % 60);
  return h ? `${h}:${pad(m)}:${sec}` : `${m}:${sec}`;
}

/** Minutes after midnight → "18:00", and back. */
export const hhmm = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
export function parseHhmm(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  return h < 24 && mm < 60 ? h * 60 + mm : null;
}
