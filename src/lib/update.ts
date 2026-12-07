// In-app updates from GitHub Releases (same flow as Chess Coach). Works without a browser,
// which matters once the guard blocks browsers. Only runs when the phone happens to be online.
import { App } from '@capacitor/app';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export const REPO = 'dom1911k/Travel-quest-log';
const LAST_CHECK = 'jq.updateLastCheck';
const SKIPPED = 'jq.updateSkipped';
// While the app is still being built, look for a new version every time it is opened or comes
// back to the front. One minute apart at most keeps well inside GitHub's 60 requests an hour.
// For the final version, set this back to a day (24 * 60 * 60 * 1000).
const CHECK_EVERY = 60 * 1000;

interface UpdaterPlugin {
  canInstall(): Promise<{ allowed: boolean }>;
  openInstallSettings(): Promise<void>;
  downloadAndInstall(options: { url: string }): Promise<void>;
  addListener(event: 'progress', cb: (p: { loaded: number; total: number }) => void): Promise<PluginListenerHandle>;
}

const Updater = registerPlugin<UpdaterPlugin>('Updater');

export interface UpdateInfo {
  version: string;
  current: string;
  notes: string;
  apkUrl: string;
  size: number;
  pageUrl: string;
}

/** Compares dotted versions: >0 if a is newer than b. A suffix such as "-dev" counts as older. */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => {
    const [main, pre] = v.replace(/^v/, '').split('-');
    return { nums: main.split('.').map((x) => Number(x) || 0), pre: !!pre };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) {
    const d = (x.nums[i] ?? 0) - (y.nums[i] ?? 0);
    if (d) return d;
  }
  if (x.pre !== y.pre) return x.pre ? -1 : 1;
  return 0;
}

export const updatesSupported = () => Capacitor.getPlatform() === 'android';

export async function currentVersion(): Promise<string> {
  if (!Capacitor.isNativePlatform()) return 'web';
  return (await App.getInfo()).version;
}

interface ReleaseJson {
  tag_name?: string;
  body?: string;
  html_url: string;
  assets?: { name: string; browser_download_url: string; size?: number }[];
}

/** Pure part of the check, testable: the update a release offers over `current`, if any. */
export function updateFromRelease(rel: ReleaseJson, current: string): UpdateInfo | null {
  const asset = (rel.assets ?? []).find((a) => a.name.toLowerCase().endsWith('.apk'));
  const version = String(rel.tag_name ?? '').replace(/^v/, '');
  if (!asset || !version || compareVersions(version, current) <= 0) return null;
  return { version, current, notes: String(rel.body ?? ''), apkUrl: asset.browser_download_url, size: asset.size ?? 0, pageUrl: rel.html_url };
}

/** Asks GitHub for the latest release. Returns null if up to date. Throws if offline. */
export async function checkForUpdate(): Promise<UpdateInfo | null> {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
  if (res.status === 404) return null; // no release yet
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  localStorage.setItem(LAST_CHECK, String(Date.now()));
  return updateFromRelease(await res.json(), await currentVersion());
}

/** Automatic check (see CHECK_EVERY), skipping a version you dismissed. Never throws. */
export async function autoCheck(): Promise<UpdateInfo | null> {
  if (!updatesSupported()) return null;
  const last = Number(localStorage.getItem(LAST_CHECK) ?? 0);
  if (Date.now() - last < CHECK_EVERY) return null;
  try {
    const u = await checkForUpdate();
    if (u && u.version === localStorage.getItem(SKIPPED)) return null;
    return u;
  } catch {
    return null; // offline: try again next time
  }
}

export function skipVersion(v: string) {
  localStorage.setItem(SKIPPED, v);
}

export type InstallResult = 'started' | 'needs-permission';

/** Downloads the APK and opens Android's installer. */
export async function installUpdate(u: UpdateInfo, onProgress: (fraction: number) => void): Promise<InstallResult> {
  const { allowed } = await Updater.canInstall();
  if (!allowed) {
    await Updater.openInstallSettings();
    return 'needs-permission';
  }
  const sub = await Updater.addListener('progress', (p) => onProgress(p.total > 0 ? p.loaded / p.total : 0));
  try {
    await Updater.downloadAndInstall({ url: u.apkUrl });
  } finally {
    await sub.remove();
  }
  return 'started';
}
