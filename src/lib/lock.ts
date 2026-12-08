import { hhmm } from './format';
import { addDays, dayKey } from './trip';

/** The lock lengths offered, in guard days; "until the trip ends" is null. */
export const LOCK_CHOICES: (number | null)[] = [3, 7, 14, null];

/** 04:00 local time on `day`. */
export const at4 = (day: string) => new Date(`${day}T04:00`).getTime();

/**
 * When a lock chosen at `now` would end: 04:00 `days` guard days from today, or at the trip end
 * (`days` null), never after 04:00 on the trip end day. Null if that's not in the future.
 * The same rule as RuleLock.end on the native side, which is what counts.
 */
export function lockEnd(now: number, days: number | null, tripEnd: string): number | null {
  const ends = [days === null ? null : at4(addDays(dayKey(now), days)), tripEnd ? at4(tripEnd) : null].filter((x): x is number => x !== null);
  if (!ends.length) return null;
  const e = Math.min(...ends);
  return e > now ? e : null;
}

/** "Mon, Dec 21 · 04:00". */
export function lockLabel(until: number): string {
  const d = new Date(until);
  return `${d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })} · ${hhmm(d.getHours() * 60 + d.getMinutes())}`;
}

export const lockedText = (until: number) => `Locked until ${lockLabel(until)}`;
