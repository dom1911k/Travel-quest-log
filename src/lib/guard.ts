import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { lockEnd, lockLabel } from './lock';

/** Native guard state, read and written only through this plugin (see GuardPlugin.kt). */

export interface GuardStatus {
  usageAccess: boolean;
  notificationAccess: boolean;
  notificationListenerConnected: boolean;
  accessibility: boolean;
  accessibilityRunning: boolean;
  deviceAdmin: boolean;
  overlay: boolean;
  /** Notifications allowed for the app (reminders). */
  notificationsAllowed: boolean;
  /** Exact alarms allowed (to-do reminder times on the minute). */
  exactAlarms: boolean;
  /** Battery usage unrestricted (recommended). */
  batteryUnrestricted: boolean;
  sdk: number;
  device: string;
  version: string;
}

export type SettingKind = 'usage' | 'notifications' | 'accessibility' | 'admin' | 'overlay' | 'appInfo' | 'appNotifications' | 'exactAlarms' | 'battery';

export interface InstalledApp {
  pkg: string;
  label: string;
  browser: boolean;
  icon?: string;
}

export interface UsageRow {
  t: number;
  pkg: string;
  cls: string;
  type: number;
  name: string;
}

export interface MediaRow {
  t: number;
  reset?: boolean;
  pkg?: string;
  key?: string;
  state?: number;
  stateName?: string;
  title?: string | null;
}

export interface NotifRow {
  t: number;
  reset?: boolean;
  what?: 'posted' | 'removed' | 'active';
  pkg?: string;
  key?: string;
  ongoing?: boolean;
  fgs?: boolean;
  category?: string | null;
  channel?: string | null;
  template?: string | null;
  media?: boolean;
}

export interface WindowRow {
  t: number;
  pkg: string;
  cls: string;
  texts?: string[];
}

export interface AudioRow {
  t: number;
  /** AudioAttributes usages playing (1 media, 2 call, 4 alarm, 5 notification, 12 navigation, 14 game). */
  usages: number[];
  music: boolean;
}

export interface ServiceRow {
  t: number;
  event: string;
}

export interface PackageSummary {
  label: string;
  foregroundMs: number;
  fgServiceMs: number;
  mediaPlayingMs: number;
  ongoingNotifMs: number;
  anyMs: number;
  fgServiceNoUiMs: number;
}

export interface Diagnostics {
  now: number;
  from: number;
  dayStart: number;
  timezone: string;
  dayKey: string;
  meditationPackages: { pkg: string; label: string }[];
  summary: Record<string, PackageSummary>;
  usage: UsageRow[];
  media: MediaRow[];
  notifications: NotifRow[];
  audio: AudioRow[];
  windows: WindowRow[];
  service: ServiceRow[];
  exits?: ExitRow[];
  guardLog?: LogEntry[];
  appErrors?: AppErrorRow[];
}

/** An error in the app's own screens. */
export interface AppErrorRow {
  t: number;
  kind: string;
  message: string;
  stack: string;
  screen: string;
}

/** A photo saved from the camera that the app never got back (Android closed it meanwhile). */
export interface RecoveredShot {
  path: string;
  takenAt: number;
  gallery: boolean;
}

/** The automatic daily backup in Documents/Japan Quest/Backups. */
export interface BackupInfo {
  lastAt: number;
  lastName?: string | null;
  lastError?: string | null;
  folder: string;
  files: { name: string; uri: string; at: number; bytes: number }[];
  written?: string | null;
}

export interface ExitRow {
  t: number;
  reason: string;
  description: string;
  importance: number;
  process: string;
}

export type WindowState = 'NEEDS_SIT' | 'TOO_EARLY' | 'AVAILABLE' | 'ACTIVE' | 'USED' | 'TOO_LATE' | 'STRICT';

/** An "Instead, maybe" item; `pkg` links it to an app that isn't blocked. */
export interface InsteadItem {
  text: string;
  pkg?: string;
}

export type Profile = 'phone' | 'strict';

/** The rules that the 24-hour rule covers (see ChangeRules.kt). */
export interface Rules {
  blocked: string[];
  meditation: string[];
  domains: string[];
  eveningStartMin: number;
  windowMinutes: number;
  /** After this (minutes after midnight) the window can't be started until the next guard day. */
  windowLatestStartMin: number;
  sitThresholdMin: number;
  profile: Profile;
  /** "YYYY-MM-DD": from 04:00 that day the guard can be ended at once. Empty: no end. */
  tripEnd: string;
}

export type PendingKind = 'UNBLOCK' | 'ADD_MEDITATION' | 'ADD_DOMAIN' | 'EVENING_START' | 'WINDOW_MINUTES' | 'LATEST_START' | 'SIT_THRESHOLD' | 'PROFILE' | 'RELEASE' | 'TRIP_END';

export interface PendingChange {
  id: string;
  kind: PendingKind;
  values: string[];
  number: number;
  createdAt: number;
  dueAt: number;
}

export interface RulesState {
  /** What you asked for: the rules once everything waiting has gone through. */
  rules: Rules;
  /** What applies right now. */
  current: Rules;
  pending: PendingChange[];
  /** Delays apply (the guard is on and not released). */
  protected: boolean;
  released: boolean;
  /** The guard was ended after the trip. */
  ended: boolean;
  endedAt: number;
  /** From 04:00 on the trip's last day: it can be ended now. */
  endEligible: boolean;
  /** The rules are locked until then (epoch ms): nothing can be loosened. 0: no lock. */
  lockUntil: number;
  profileChosen: boolean;
  instead: InsteadItem[];
  meditationIsDefault: boolean;
  deviceAdmin: boolean;
  /** From setRules: the changes this call had to put on the 24-hour wait. */
  delayed?: PendingChange[];
}

export interface TimerState {
  running: boolean;
  endsAt: number;
  minutes: number;
}

export interface GuardState {
  now: number;
  day: string;
  sit: { sat: boolean; method: 'auto' | 'timer' | 'manual' | null; detail: string | null; autoMs: number; thresholdMs: number };
  window: { state: WindowState; endsAt: number; opensAt: number; latestAt: number; minutes: number };
  passesToday: number;
  nextWaitMs: number;
  timer: TimerState;
  guardOn: boolean;
  profile: Profile;
  ended: boolean;
  tripEnd: string;
  endEligible: boolean;
  /** See RulesState.lockUntil. */
  lockUntil: number;
}

export type LogEntry = { t: number; day: string; tz: string } & (
  | { type: 'sit'; method: 'auto' | 'timer' | 'manual'; minutes?: number; app?: string; where?: string }
  | { type: 'window'; minutes: number }
  | { type: 'pass'; outcome: 'granted' | 'cancelled'; pkg: string; app: string; reason: string; waitMs: number; waitedMs?: number }
  | { type: 'timer_stopped'; minutes: number; sat_ms: number }
  | { type: 'protection'; what: 'release_started' | 'released' | 'armed' | 'trip_ended' | 'restarted' | 'locked' | 'lock_extended'; until?: number; cancelled?: number }
);

/** The guard's part of an export (opaque to the web side). */
export interface NativeExport {
  prefs: Record<string, unknown>;
  log: LogEntry[];
}

/** Pages the native side can ask for (block screen links, timer notification). */
export type NativePage = 'sit' | 'guardSettings' | 'today' | 'evening';

/** The evening reminder: not a guard rule, changes apply at once. */
export interface ReminderSettings {
  on: boolean;
  /** Minutes after midnight, default 21:00. */
  minute: number;
  notificationsAllowed: boolean;
}

/** What the reminder needs to know about today (mirrored to the native side). */
export interface ReminderState {
  day: string;
  picked: boolean;
  photos: number;
  starred: boolean;
  tripStart: string;
  tripEnd: string;
  /** From the itinerary: on these days the reminder comes at 23:15. */
  workdays: string[];
  /** Every to-do: its due days from today on (assuming nothing more is ticked), today's tick, its own time. */
  todos: { id: string; title: string; due: string[]; done: boolean; remindMin?: number }[];
}

interface GuardPlugin {
  getStatus(): Promise<GuardStatus>;
  openSetting(o: { kind: SettingKind }): Promise<void>;
  listApps(o?: { icons?: boolean }): Promise<{ apps: InstalledApp[] }>;
  getRules(): Promise<RulesState>;
  setRules(o: Partial<Rules>): Promise<RulesState>;
  cancelPending(o: { id: string }): Promise<RulesState>;
  releaseGuard(): Promise<RulesState>;
  /** From 04:00 on the trip's last day: ends the guard at once. */
  endGuard(): Promise<RulesState>;
  /** After the trip: guarded again, with no trip end. */
  restartGuard(): Promise<RulesState>;
  /** Lock the rules for 3, 7 or 14 days, or until the trip ends (null). Extending only. */
  lockRules(o: { days: number | null }): Promise<RulesState>;
  armGuard(): Promise<RulesState>;
  setInstead(o: { instead: InsteadItem[] }): Promise<RulesState>;
  takePhoto(): Promise<{ cancelled?: boolean; path?: string; takenAt?: number; gallery?: boolean }>;
  pickPhotos(o: { max: number }): Promise<{ photos: { path: string; takenAt: number }[]; failed?: number }>;
  rescuePhotos(): Promise<{ photos: RecoveredShot[] }>;
  ackRecovered(o: { paths: string[] }): Promise<void>;
  makeThumbs(): Promise<{ made: number }>;
  openTripBook(o: { html: string; large: string[]; small: string[]; title: string }): Promise<void>;
  backup(o: { web: string; mode: 'snapshot' | 'open' | 'now' | 'prePhotos' }): Promise<BackupInfo>;
  getBackups(): Promise<BackupInfo>;
  readBackup(o: { uri: string }): Promise<{ text: string; photos: number }>;
  logError(o: { kind: string; message: string; stack: string; screen: string }): Promise<void>;
  setEvening(o: { on: boolean }): Promise<{ systemDark: boolean }>;
  systemDark(): Promise<{ dark: boolean }>;
  getReminder(): Promise<ReminderSettings>;
  setReminder(o: { on?: boolean; minute?: number }): Promise<ReminderSettings>;
  setReminderState(o: ReminderState): Promise<void>;
  exactAlarms(): Promise<{ allowed: boolean }>;
  openExactAlarms(): Promise<void>;
  openWebApp(o?: { url?: string; builtin?: boolean }): Promise<void>;
  exportNative(): Promise<NativeExport>;
  importNative(o: { data: NativeExport }): Promise<{ logAdded: number; delayed: number }>;
  shareExport(o: { name: string; text: string; zip: boolean }): Promise<{ bytes: number }>;
  pickImport(o?: { backups?: boolean }): Promise<{ text?: string; photos?: number; cancelled?: boolean }>;
  getDiagnostics(o?: { from?: number }): Promise<Diagnostics>;
  clearDiagnostics(): Promise<void>;
  getState(): Promise<GuardState>;
  startWindow(): Promise<GuardState>;
  confirmSit(o: { where: string }): Promise<GuardState & { ok: boolean }>;
  startTimer(o: { minutes: number }): Promise<TimerState>;
  stopTimer(): Promise<void>;
  getLog(): Promise<{ entries: LogEntry[] }>;
  takeLaunchPage(): Promise<{ page?: NativePage | null }>;
  addListener(event: 'navigate', fn: (e: { page: NativePage }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'photosRecovered', fn: () => void): Promise<PluginListenerHandle>;
  addListener(event: 'tripBookProgress', fn: (e: { done: number; total: number }) => void): Promise<PluginListenerHandle>;
}

export const isNative = Capacitor.isNativePlatform();

/** In a desktop browser (vite dev) there is no native side: a harmless stand-in for layout work. */
const webStub: GuardPlugin = {
  async getStatus() {
    return {
      // A browser has no Android permissions; this mix shows each state on Guard health.
      usageAccess: true,
      notificationAccess: true,
      notificationListenerConnected: true,
      accessibility: true,
      accessibilityRunning: true,
      deviceAdmin: false,
      overlay: false,
      notificationsAllowed: true,
      exactAlarms: false,
      batteryUnrestricted: false,
      sdk: 0,
      device: 'Browser',
      version: 'web',
    };
  },
  async openSetting() {},
  async listApps() {
    return {
      apps: [
        { pkg: 'com.spotlightsix.zentimerlite2', label: 'Insight Timer', browser: false },
        { pkg: 'com.android.chrome', label: 'Chrome', browser: true },
      ],
    };
  },
  async getRules() {
    return stubRules();
  },
  async setRules(o) {
    // Like the guard: unblocking waits 24 hours (and is refused while locked); the rest applies here at once.
    const now = Date.now();
    const unblocked = o.blocked ? stub.rules.blocked.filter((p) => !o.blocked!.includes(p)) : [];
    if (unblocked.length && stub.lockUntil > now) throw new Error(`The rules are locked until ${lockLabel(stub.lockUntil)}.`);
    const delayed: PendingChange[] = unblocked.length
      ? [{ id: `u${now}`, kind: 'UNBLOCK', values: unblocked, number: 0, createdAt: now, dueAt: now + 86_400_000 }]
      : [];
    stub.pending = [...stub.pending, ...delayed];
    stub.rules = { ...stub.rules, ...o, ...(o.blocked ? { blocked: [...o.blocked, ...unblocked] } : {}) };
    return { ...stubRules(), delayed };
  },
  async cancelPending({ id }) {
    stub.pending = stub.pending.filter((p) => p.id !== id);
    return stubRules();
  },
  async releaseGuard() {
    if (stub.lockUntil > Date.now()) throw new Error(`The rules are locked until ${lockLabel(stub.lockUntil)}.`);
    const now = Date.now();
    stub.pending = [...stub.pending, { id: 'r', kind: 'RELEASE', values: [], number: 0, createdAt: now, dueAt: now + 86_400_000 }];
    return stubRules();
  },
  async armGuard() {
    return stubRules();
  },
  async endGuard() {
    if (!stubEligible()) throw new Error('The trip isn’t over yet.');
    stub.ended = true;
    return stubRules();
  },
  async lockRules({ days }) {
    const end = lockEnd(Date.now(), days, stub.rules.tripEnd);
    if (!end) throw new Error(days === null ? 'There’s no trip end date to lock until.' : 'That lock would end right away.');
    if (stub.lockUntil > Date.now() && end < stub.lockUntil) throw new Error('A lock can only be extended.');
    stub.lockUntil = Math.max(end, stub.lockUntil);
    stub.pending = [];
    return stubRules();
  },
  async restartGuard() {
    stub.ended = false;
    stub.rules = { ...stub.rules, tripEnd: '' };
    return stubRules();
  },
  async setInstead({ instead }) {
    stub.instead = instead;
    return stubRules();
  },
  async takePhoto() {
    return { cancelled: true }; // the browser path in photos.ts handles it
  },
  async pickPhotos() {
    return { photos: [] };
  },
  async rescuePhotos() {
    return { photos: [] };
  },
  async ackRecovered() {},
  async makeThumbs() {
    return { made: 0 };
  },
  async openTripBook({ html }) {
    const w = window.open('', '_blank');
    w?.document.write(html);
  },
  async backup({ mode }) {
    if (mode === 'now') stub.backups = [{ name: `japan-quest-${new Date().toISOString().slice(0, 10)}-2102.json`, uri: 'stub', at: Date.now(), bytes: 182_000 }, ...stub.backups].slice(0, 7);
    return { lastAt: stub.backups[0]?.at ?? 0, folder: 'Documents/Japan Quest/Backups', files: [...stub.backups], written: mode === 'now' ? stub.backups[0].name : null };
  },
  async getBackups() {
    return { lastAt: stub.backups[0]?.at ?? 0, folder: 'Documents/Japan Quest/Backups', files: [...stub.backups] };
  },
  async readBackup() {
    throw new Error('Only in the app');
  },
  async logError() {},
  async setEvening() {
    return { systemDark: window.matchMedia('(prefers-color-scheme: dark)').matches };
  },
  async systemDark() {
    return { dark: window.matchMedia('(prefers-color-scheme: dark)').matches };
  },
  async getReminder() {
    return { ...stub.reminder };
  },
  async setReminder(o) {
    stub.reminder = { ...stub.reminder, ...o };
    return { ...stub.reminder };
  },
  async setReminderState() {},
  async exactAlarms() {
    return { allowed: true };
  },
  async openExactAlarms() {},
  async openWebApp() {
    window.open('https://jpdb.io', '_blank');
  },
  async exportNative() {
    return { prefs: { stub: true }, log: [] };
  },
  async importNative() {
    return { logAdded: 0, delayed: 0 };
  },
  async shareExport({ name, text }) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    a.click();
    return { bytes: text.length };
  },
  async pickImport() {
    return { cancelled: true };
  },
  async getDiagnostics() {
    const now = Date.now();
    return {
      now,
      from: now - 3600_000,
      dayStart: now - 3600_000,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      dayKey: new Date().toISOString().slice(0, 10),
      meditationPackages: [{ pkg: 'com.spotlightsix.zentimerlite2', label: 'Insight Timer' }],
      summary: {},
      usage: [],
      media: [],
      notifications: [],
      audio: [],
      windows: [],
      service: [],
    };
  },
  async clearDiagnostics() {},
  async getState() {
    return stubState();
  },
  async startWindow() {
    stub.windowStartedAt = Date.now();
    return stubState();
  },
  async confirmSit({ where }) {
    const ok = where.trim().length >= 8;
    if (ok) stub.sat = true;
    return { ...stubState(), ok };
  },
  async startTimer({ minutes }) {
    stub.timerEndsAt = Date.now() + minutes * 60_000;
    stub.timerMinutes = minutes;
    return stubState().timer;
  },
  async stopTimer() {
    stub.timerEndsAt = 0;
  },
  async getLog() {
    return { entries: [] };
  },
  async takeLaunchPage() {
    return { page: null };
  },
  async addListener() {
    return { remove: async () => {} };
  },
};

const stub = {
  sat: false,
  windowStartedAt: 0,
  timerEndsAt: 0,
  timerMinutes: 0,
  rules: {
    blocked: ['com.android.chrome'],
    meditation: ['com.spotlightsix.zentimerlite2'],
    domains: ['jpdb.io'],
    eveningStartMin: 18 * 60,
    windowMinutes: 15,
    windowLatestStartMin: 22 * 60 + 30,
    sitThresholdMin: 15,
    profile: 'phone',
    tripEnd: '',
  } as Rules,
  ended: false,
  lockUntil: 0,
  pending: [] as PendingChange[],
  reminder: { on: true, minute: 21 * 60, notificationsAllowed: true } as ReminderSettings,
  backups: [] as BackupInfo['files'],
  instead: ['Read on the e-reader', 'An audiobook', 'Write 1 journal page', 'Walk to the konbini', "Today's quest", 'A sento'].map((text): InsteadItem => ({ text })),
};

function stubRules(): RulesState {
  const waiting = (p: string) => stub.pending.some((c) => c.kind === 'UNBLOCK' && c.values.includes(p));
  return {
    rules: { ...stub.rules, blocked: stub.rules.blocked.filter((p) => !waiting(p)) },
    current: { ...stub.rules },
    pending: [...stub.pending],
    protected: true,
    released: stub.ended,
    ended: stub.ended,
    endedAt: 0,
    endEligible: stubEligible(),
    lockUntil: stub.lockUntil > Date.now() ? stub.lockUntil : 0,
    profileChosen: true,
    instead: [...stub.instead],
    meditationIsDefault: true,
    deviceAdmin: false,
  };
}

function stubState(): GuardState {
  const now = Date.now();
  const opens = new Date();
  opens.setHours(18, 0, 0, 0);
  const latest = new Date();
  latest.setHours(22, 30, 0, 0);
  const endsAt = stub.windowStartedAt + 15 * 60_000;
  const state: WindowState =
    now < endsAt ? 'ACTIVE' : stub.windowStartedAt ? 'USED' : now >= latest.getTime() ? 'TOO_LATE' : !stub.sat ? 'NEEDS_SIT' : now < opens.getTime() ? 'TOO_EARLY' : 'AVAILABLE';
  const timerRunning = stub.timerEndsAt > now;
  return {
    now,
    day: new Date().toISOString().slice(0, 10),
    sit: { sat: stub.sat, method: stub.sat ? 'manual' : null, detail: stub.sat ? 'Without the phone: the park' : null, autoMs: 4 * 60_000, thresholdMs: 15 * 60_000 },
    window: { state, endsAt: state === 'ACTIVE' ? endsAt : 0, opensAt: opens.getTime(), latestAt: latest.getTime(), minutes: 15 },
    passesToday: 0,
    nextWaitMs: 60_000,
    timer: { running: timerRunning, endsAt: timerRunning ? stub.timerEndsAt : 0, minutes: stub.timerMinutes },
    guardOn: false,
    profile: stub.rules.profile,
    ended: stub.ended,
    tripEnd: stub.rules.tripEnd,
    endEligible: stubEligible(),
    lockUntil: stub.lockUntil > Date.now() ? stub.lockUntil : 0,
  };
}

/** Like the native side: from 04:00 on the trip end day. */
function stubEligible(): boolean {
  const d = new Date(Date.now() - 4 * 3600_000);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return !!stub.rules.tripEnd && day >= stub.rules.tripEnd;
}

export const Guard: GuardPlugin = isNative ? registerPlugin<GuardPlugin>('Guard') : webStub;
