import { describe, expect, it } from 'vitest';
import { buildReport } from './report';
import { minutes } from './format';
import type { Diagnostics } from './guard';

describe('minutes', () => {
  it('formats short, medium and long durations', () => {
    expect(minutes(0)).toBe('0 min');
    expect(minutes(90_000)).toBe('1.5 min');
    expect(minutes(25 * 60_000)).toBe('25 min');
    expect(minutes(75 * 60_000)).toBe('1 h 15 min');
  });
});

describe('buildReport', () => {
  it('lists every section and the raw rows', () => {
    const t = new Date(2026, 11, 10, 7, 0, 0).getTime();
    const d: Diagnostics = {
      now: t + 3600_000,
      from: t - 3 * 3600_000,
      dayStart: t - 3 * 3600_000,
      timezone: 'Asia/Tokyo',
      dayKey: '2026-12-10',
      meditationPackages: [{ pkg: 'com.spotlightsix.zentimerlite2', label: 'Insight Timer' }],
      summary: {
        'com.spotlightsix.zentimerlite2': {
          label: 'Insight Timer',
          foregroundMs: 60_000,
          fgServiceMs: 20 * 60_000,
          mediaPlayingMs: 0,
          ongoingNotifMs: 20 * 60_000,
          anyMs: 21 * 60_000,
          fgServiceNoUiMs: 20 * 60_000,
        },
      },
      usage: [{ t, pkg: 'com.spotlightsix.zentimerlite2', cls: 'com.spotlightsix.zentimerlite2.TimerService', type: 19, name: 'FOREGROUND_SERVICE_START' }],
      media: [{ t, reset: true }],
      notifications: [],
      audio: [{ t, usages: [1], music: true }],
      windows: [{ t, pkg: 'com.android.settings', cls: 'com.android.settings.SubSettings', texts: ['App info', 'Japan Quest'] }],
      service: [{ t, event: 'accessibility_connected' }],
    };
    const r = buildReport(d, null);
    expect(r).toContain('fg-service 20 min');
    expect(r).toContain('07:00:00  FOREGROUND_SERVICE_START');
    expect(r).toContain('.TimerService');
    expect(r).toContain('listener (re)connected');
    expect(r).toContain('[App info | Japan Quest]');
    expect(r).toContain('usages=[media] music=true');
  });
});
