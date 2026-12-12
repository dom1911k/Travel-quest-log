import type { GuardStatus, SettingKind } from './guard';

/**
 * Guard health: one row per thing the guard (or a reminder) depends on, built from a snapshot of
 * Android's permissions. Pure, so the amber logic is tested without a phone.
 */
export type HealthKey = 'accessibility' | 'usage' | 'notificationAccess' | 'admin' | 'notifications' | 'exactAlarms' | 'battery';

/** required: a miss turns the dot amber. recommended: never amber. idle: not needed right now. */
export type HealthLevel = 'required' | 'recommended' | 'idle';

export interface HealthRow {
  key: HealthKey;
  title: string;
  /** What it's for: "Required for sit detection". */
  why: string;
  level: HealthLevel;
  ok: boolean;
  /** Short status: "Running", "Off: nothing is blocked". */
  status: string;
  /** What's missing means, for the calm line on Today: "nothing is blocked". */
  effect: string;
  /** "is off" unless it reads better otherwise ("isn't running", "are off"). */
  off?: string;
  /** The settings page that fixes it. */
  fix: SettingKind;
}

export interface Health {
  rows: HealthRow[];
  /** Required items that are missing. */
  missing: HealthKey[];
  /** Something required is missing: the dot in Today's header turns amber. */
  amber: boolean;
}

export interface HealthInput {
  status: GuardStatus;
  /** Some to-do has a remind time: only then are exact alarms needed. */
  remindTimes: boolean;
}

export function buildHealth({ status: s, remindTimes }: HealthInput): Health {
  const row = (r: Omit<HealthRow, 'status'> & { status?: string }): HealthRow => ({
    ...r,
    status: r.status ?? (r.ok ? 'On' : `Off: ${r.effect}`),
  });
  const rows: HealthRow[] = [
    row({
      key: 'accessibility',
      title: 'Accessibility service',
      why: 'Required: it shows the block screen',
      level: 'required',
      ok: s.accessibilityRunning,
      effect: 'nothing is blocked',
      off: 'isn’t running',
      status: s.accessibilityRunning
        ? 'Running'
        : s.accessibility
          ? 'Switched on, but not running. Turn it off and on again.'
          : 'Off: nothing is blocked',
      fix: 'accessibility',
    }),
    row({
      key: 'usage',
      title: 'Usage access',
      why: 'Required for sit detection',
      level: 'required',
      ok: s.usageAccess,
      effect: 'sits in your meditation app aren’t counted',
      status: s.usageAccess ? 'Allowed' : undefined,
      fix: 'usage',
    }),
    row({
      key: 'notificationAccess',
      title: 'Notification access',
      why: 'Required for sit detection with the screen locked',
      level: 'required',
      ok: s.notificationAccess,
      effect: 'a sit with the screen locked isn’t counted',
      status: s.notificationAccess
        ? s.notificationListenerConnected
          ? 'Allowed'
          : 'Allowed, but Android hasn’t started the listener yet'
        : undefined,
      fix: 'notifications',
    }),
    row({
      key: 'admin',
      title: 'Device admin',
      why: 'Required for escape protection',
      level: 'required',
      ok: s.deviceAdmin,
      effect: 'the app can be uninstalled on a whim',
      fix: 'admin',
    }),
    row({
      key: 'notifications',
      title: 'Notifications',
      // A to-do with a remind time (a pill) must be heard; the evening reminder alone can wait.
      why: remindTimes ? 'Required: a to-do has a remind time' : 'Recommended, for the evening reminder',
      level: remindTimes ? 'required' : 'recommended',
      ok: s.notificationsAllowed,
      effect: 'reminders stay silent',
      off: 'are off',
      status: s.notificationsAllowed ? 'Allowed' : undefined,
      fix: 'appNotifications',
    }),
    row({
      key: 'exactAlarms',
      title: 'Exact alarms',
      why: 'Needed when a to-do has a remind time',
      level: remindTimes ? 'required' : 'idle',
      ok: s.exactAlarms,
      effect: 'to-do reminders can come a few minutes late',
      off: 'are off',
      status: s.exactAlarms ? 'Allowed' : remindTimes ? undefined : 'Not needed: no to-do has a remind time',
      fix: 'exactAlarms',
    }),
    row({
      key: 'battery',
      title: 'Battery unrestricted',
      why: 'Recommended, not required',
      level: 'recommended',
      ok: s.batteryUnrestricted,
      effect: 'Android may delay the guard’s background checks',
      status: s.batteryUnrestricted ? 'Unrestricted' : 'Optimized: Android may delay the guard’s background checks',
      fix: 'battery',
    }),
  ];
  const missing = rows.filter((r) => r.level === 'required' && !r.ok).map((r) => r.key);
  return { rows, missing, amber: missing.length > 0 };
}

/** When each missing required item was first seen missing (epoch ms). */
export type MissingSince = Partial<Record<HealthKey, number>>;

/** Keeps the first-seen time of what's still missing, starts the clock for new ones, drops the fixed. */
export function trackMissing(prev: MissingSince, missing: HealthKey[], now: number): MissingSince {
  const next: MissingSince = {};
  for (const k of missing) next[k] = prev[k] ?? now;
  return next;
}

export const sameMissing = (a: MissingSince, b: MissingSince) => {
  const ka = Object.keys(a) as HealthKey[];
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
};

export const LONG_MISSING_MS = 60 * 60_000;

/** The required items missing for more than an hour, in row order. */
export function longMissing(health: Health, since: MissingSince, now: number): HealthRow[] {
  return health.rows.filter((r) => health.missing.includes(r.key) && since[r.key] !== undefined && now - since[r.key]! > LONG_MISSING_MS);
}

/** The one calm line on Today's guard card: "Usage access is off, so sits … aren't counted." */
export function calmLine(rows: HealthRow[]): string | null {
  const r = rows[0];
  if (!r) return null;
  const more = rows.length > 1 ? ` (and ${rows.length - 1} more)` : '';
  return `${r.title} ${r.off ?? 'is off'}${more}, so ${r.effect}.`;
}
