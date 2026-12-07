import type { PendingChange } from './guard';
import { hhmm } from './format';

/** "23 h 10 min", "45 min", "under a minute": how long a change still waits. */
export function waitLeft(dueAt: number, now: number): string {
  const min = Math.ceil((dueAt - now) / 60_000);
  if (min <= 0) return 'any moment now';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** What a waiting change will do, in words. `label` turns package names into app names. */
export function describePending(p: PendingChange, label: (pkg: string) => string = (x) => x): string {
  const list = (xs: string[]) => xs.join(', ');
  switch (p.kind) {
    case 'UNBLOCK':
      return `Unblock ${list(p.values.map(label))}`;
    case 'ADD_MEDITATION':
      return `Count ${list(p.values.map(label))} as meditation`;
    case 'ADD_DOMAIN':
      return `Allow ${list(p.values)} in the web screen`;
    case 'EVENING_START':
      return `Evening window opens at ${hhmm(p.number)}`;
    case 'WINDOW_MINUTES':
      return `Evening window of ${p.number} minutes`;
    case 'LATEST_START':
      return `Evening window can be started until ${hhmm(p.number)}`;
    case 'SIT_THRESHOLD':
      return `A sit counts after ${p.number} minutes`;
    case 'PROFILE':
      return p.values[0] === 'strict' ? 'Strict device' : 'Switch this device to the phone profile';
    case 'RELEASE':
      return 'Release the guard';
  }
}
