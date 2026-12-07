import type { Diagnostics, GuardStatus } from './guard';
import { clock, dateTime, minutes, shortClass } from './format';

/** Plain-text diagnostic report, made to be pasted into a chat. Raw rows, no interpretation. */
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

  out('== SERVICE LIFECYCLE (7 days) ==');
  for (const r of d.service) out(`${dateTime(r.t)}  ${r.event}`);
  out();

  out('== USAGE EVENTS (meditation apps + screen/keyguard) ==');
  for (const r of d.usage) out(`${clock(r.t)}  ${r.name.padEnd(24)} ${r.pkg} ${shortClass(r.pkg, r.cls)}`);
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

  out('== AUDIO PLAYING (all apps; Android does not say which) ==');
  for (const r of d.audio ?? []) out(`${clock(r.t)}  usages=[${r.usages.map(usageName).join(', ')}] music=${r.music}`);
  out();

  out('== WINDOWS (last 300; texts only for Settings) ==');
  for (const r of d.windows) out(`${clock(r.t)}  ${r.pkg} ${shortClass(r.pkg, r.cls)}${r.texts?.length ? `  [${r.texts.join(' | ')}]` : ''}`);

  return lines.join('\n');
}

const USAGES: Record<number, string> = { 1: 'media', 2: 'call', 4: 'alarm', 5: 'notification', 12: 'navigation', 13: 'sonification', 14: 'game', 16: 'assistant' };
export const usageName = (u: number) => USAGES[u] ?? String(u);
