import { Capacitor, registerPlugin } from '@capacitor/core';

/** Native guard state, read and written only through this plugin (see GuardPlugin.kt). */

export interface GuardStatus {
  usageAccess: boolean;
  notificationAccess: boolean;
  notificationListenerConnected: boolean;
  accessibility: boolean;
  accessibilityRunning: boolean;
  deviceAdmin: boolean;
  overlay: boolean;
  sdk: number;
  device: string;
  version: string;
}

export type SettingKind = 'usage' | 'notifications' | 'accessibility' | 'admin' | 'overlay' | 'appInfo';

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
  windows: WindowRow[];
  service: ServiceRow[];
}

interface GuardPlugin {
  getStatus(): Promise<GuardStatus>;
  openSetting(o: { kind: SettingKind }): Promise<void>;
  listApps(o?: { icons?: boolean }): Promise<{ apps: InstalledApp[] }>;
  getMeditationPackages(): Promise<{ packages: string[]; isDefault: boolean }>;
  setMeditationPackages(o: { packages: string[] }): Promise<void>;
  getDiagnostics(o?: { from?: number }): Promise<Diagnostics>;
  clearDiagnostics(): Promise<void>;
}

export const isNative = Capacitor.isNativePlatform();

/** In a desktop browser (vite dev) there is no native side: a harmless stand-in for layout work. */
const webStub: GuardPlugin = {
  async getStatus() {
    return {
      usageAccess: false,
      notificationAccess: false,
      notificationListenerConnected: false,
      accessibility: false,
      accessibilityRunning: false,
      deviceAdmin: false,
      overlay: false,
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
  async getMeditationPackages() {
    return { packages: ['com.spotlightsix.zentimerlite2'], isDefault: true };
  },
  async setMeditationPackages() {},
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
      windows: [],
      service: [],
    };
  },
  async clearDiagnostics() {},
};

export const Guard: GuardPlugin = isNative ? registerPlugin<GuardPlugin>('Guard') : webStub;
