import { exportWeb } from './db';
import { Guard, isNative, type BackupInfo } from './guard';

let lastSent = '';

/**
 * The daily backup. "open": at app start, backs up if 20+ hours have passed. "snapshot": when
 * the app goes to the background, leaves the latest data for the evening alarm's backup.
 * "now": the button on the Data screen.
 */
export async function autoBackup(mode: 'open' | 'snapshot' | 'now'): Promise<BackupInfo | null> {
  if (!isNative && mode !== 'now') return null;
  const web = JSON.stringify(await exportWeb());
  if (mode === 'snapshot' && web === lastSent) return null;
  const r = await Guard.backup({ web, mode });
  lastSent = web;
  return r;
}

/** "today, 21:02", "yesterday, 21:02" or "Dec 9, 21:02". */
export function whenText(at: number, now = Date.now()): string {
  const d = new Date(at);
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const day = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (day(d) === day(new Date(now))) return `today, ${time}`;
  if (day(d) === day(y)) return `yesterday, ${time}`;
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`;
}
