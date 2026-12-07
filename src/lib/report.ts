import type { Diagnostics, GuardStatus, UsageRow } from './guard';
import { clock, dateTime, minutes, shortClass } from './format';
import { describeEntry } from '../screens/GuardLogScreen';

/** Screen on/off and keyguard events. */
const SYSTEM_TYPES = new Set([15, 16, 17, 18, 26, 27]);
/** Usage event types that say nothing about a sit. */
const NOISE_TYPES = new Set([11]); // STANDBY_BUCKET_CHANGED
/** Screen events this close to meditation-app activity are kept in the report. */
const NEAR_MS = 20 * 60_000;

/**
 * Usage rows worth reading: the meditation apps' events, plus screen/keyguard events within
 * 20 minutes of one of them (whether the screen was locked during a sit). Leaves out the
 * hundreds of screen events of a normal day, which made the report too long to paste.
 */
export function relevantUsage(usage: UsageRow[]): { rows: UsageRow[]; dropped: number } {
  const appTimes = usage.filter((r) => !SYSTEM_TYPES.has(r.type) && !NOISE_TYPES.has(r.type)).map((r) => r.t);
  const near = (t: number) => appTimes.some((a) => Math.abs(a - t) <= NEAR_MS);
  const rows = usage.filter((r) => !NOISE_TYPES.has(r.type) && (!SYSTEM_TYPES.has(r.type) || near(r.t)));
  return { rows, dropped: usage.length - rows.length };
}

const USAGES: Record<number, string> = { 1: 'media', 2: 'call', 4: 'alarm', 5: 'notification', 12: 'navigation', 13: 'sonification', 14: 'game', 16: 'assistant' };
export const usageName = (u: number) => USAGES[u] ?? String(u);

/**
 * Plain-text diagnostic report, made to be pasted into a chat. Most useful sections first,
 * so a report cut short by the chat still carries them.
 */
export function buildReport(d: Diagnostics, status: GuardStatus | null): string {
  const lines: string[] = [];
  const out = (s = '') => lines.push(s);

  out(`Japan Quest diagnostic report`);
  out(`Generated ${dateTime(d.now)} (${d.timezone}), covering from ${dateTime(d.from)}; guard day ${d.dayKey}`);
  if (status) {
    out(`${status.device}, SDK ${status.sdk}, app ${status.version}`);
    out(
      `Permissions: usage=${status.usageAccess} notif=${status.notificationAccess} (listener ${status.notificationListenerConnected ? 'connected' : 'NOT connected'}) ` +
        `a11y=${status.accessibility} (${status.accessibilityRunning ? 'running' : 'NOT running'}) admin=${status.deviceAdmin} overlay=${status.overlay}`,
    );
  }
  out(`Meditation packages: ${d.meditationPackages.map((m) => `${m.label} (${m.pkg})`).join(', ') || 'none'}`);
  out();

  out('== SUMMARY (minutes per signal) ==');
  for (const [pkg, s] of Object.entries(d.summary)) {
    out(`${s.label} (${pkg})`);
    out(`  foreground ${minutes(s.foregroundMs)} | fg-service ${minutes(s.fgServiceMs)} | media PLAYING ${minutes(s.mediaPlayingMs)} | notification ${minutes(s.ongoingNotifMs)}`);
    out(`  any signal ${minutes(s.anyMs)} | fg-service or media ${minutes(s.fgServiceNoUiMs)}`);
  }
  out();

  out('== GUARD LOG ==');
  for (const e of d.guardLog ?? []) {
    const { title, detail } = describeEntry(e);
    out(`${clock(e.t, false)}  ${title}${detail ? `: ${detail}` : ''}`);
  }
  out();

  out('== PROCESS EXITS (why Android last stopped Japan Quest) ==');
  for (const r of d.exits ?? []) out(`${dateTime(r.t)}  ${r.reason}${r.description ? `  ${r.description}` : ''}`);
  out();

  out('== SERVICE LIFECYCLE (7 days) ==');
  for (const r of d.service) out(`${dateTime(r.t)}  ${r.event}`);
  out();

  out('== AUDIO PLAYING (all apps; Android does not say which) ==');
  for (const r of d.audio ?? []) out(`${clock(r.t)}  usages=[${r.usages.map(usageName).join(', ')}] music=${r.music}`);
  out();

  out('== MEDIA SESSIONS (all apps, state changes) ==');
  for (const r of d.media) {
    if (r.reset) out(`${clock(r.t)}  --- listener (re)connected ---`);
    else out(`${clock(r.t)}  ${(r.stateName ?? '').padEnd(10)} ${r.pkg} ${r.key?.split('#')[1] ?? ''}${r.title ? `  "${r.title}"` : ''}`);
  }
  out();

  out('== NOTIFICATIONS (meditation apps, metadata only) ==');
  for (const r of d.notifications) {
    if (r.reset) out(`${clock(r.t)}  --- listener (re)connected ---`);
    else
      out(
        `${clock(r.t)}  ${(r.what ?? '').padEnd(7)} ${r.pkg} ongoing=${r.ongoing} fgs=${r.fgs} media=${r.media} cat=${r.category ?? '-'} ch=${r.channel ?? '-'} tpl=${r.template?.split('$').pop() ?? '-'} key=${r.key}`,
      );
  }
  out();

  const { rows, dropped } = relevantUsage(d.usage);
  out(`== USAGE EVENTS (meditation apps + screen/keyguard near them; ${dropped} other screen events left out) ==`);
  for (const r of rows) out(`${clock(r.t)}  ${r.name.padEnd(24)} ${r.pkg} ${shortClass(r.pkg, r.cls)}`);
  out();

  const settings = d.windows.filter((r) => r.texts?.length).slice(-40);
  out(`== SETTINGS WINDOWS (last ${settings.length} of ${d.windows.length} windows) ==`);
  for (const r of settings) out(`${clock(r.t)}  ${r.pkg} ${shortClass(r.pkg, r.cls)}  [${r.texts!.join(' | ')}]`);

  return lines.join('\n');
}
