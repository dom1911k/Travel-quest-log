import { describe, expect, it } from 'vitest';
import type { GuardStatus } from './guard';
import { buildHealth, calmLine, longMissing, trackMissing } from './health';

const allOk: GuardStatus = {
  usageAccess: true,
  notificationAccess: true,
  notificationListenerConnected: true,
  accessibility: true,
  accessibilityRunning: true,
  deviceAdmin: true,
  overlay: true,
  notificationsAllowed: true,
  exactAlarms: true,
  batteryUnrestricted: true,
  sdk: 35,
  device: 'Google Pixel 9',
  version: '0.3.1',
};
const snap = (o: Partial<GuardStatus>): GuardStatus => ({ ...allOk, ...o });
const HOUR = 3_600_000;

describe('guard health', () => {
  it('is quiet when everything is on', () => {
    const h = buildHealth({ status: allOk, remindTimes: true });
    expect(h.amber).toBe(false);
    expect(h.missing).toEqual([]);
    expect(h.rows.map((r) => r.key)).toEqual(['accessibility', 'usage', 'notificationAccess', 'admin', 'notifications', 'exactAlarms', 'battery']);
    expect(h.rows.every((r) => r.ok)).toBe(true);
  });

  it('turns amber for each required item', () => {
    const cases: [Partial<GuardStatus>, string][] = [
      [{ accessibilityRunning: false }, 'accessibility'],
      [{ usageAccess: false }, 'usage'],
      [{ notificationAccess: false }, 'notificationAccess'],
      [{ deviceAdmin: false }, 'admin'],
      [{ notificationsAllowed: false }, 'notifications'],
    ];
    for (const [o, key] of cases) {
      const h = buildHealth({ status: snap(o), remindTimes: true });
      expect(h.amber, key).toBe(true);
      expect(h.missing).toEqual([key]);
    }
  });

  it('counts a switched-on accessibility service that is not running as missing', () => {
    const h = buildHealth({ status: snap({ accessibility: true, accessibilityRunning: false }), remindTimes: false });
    expect(h.missing).toEqual(['accessibility']);
    expect(h.rows[0].status).toMatch(/not running/);
  });

  it('needs notifications only once a to-do has a remind time; before that they are recommended', () => {
    const without = buildHealth({ status: snap({ notificationsAllowed: false }), remindTimes: false });
    expect(without.amber).toBe(false);
    expect(without.rows.find((r) => r.key === 'notifications')).toMatchObject({ level: 'recommended', ok: false });
    const withTimes = buildHealth({ status: snap({ notificationsAllowed: false }), remindTimes: true });
    expect(withTimes.missing).toEqual(['notifications']);
    expect(withTimes.rows.find((r) => r.key === 'notifications')).toMatchObject({ level: 'required', why: 'Required: a to-do has a remind time' });
  });

  it('needs exact alarms only when a to-do has a remind time', () => {
    const without = buildHealth({ status: snap({ exactAlarms: false }), remindTimes: false });
    expect(without.amber).toBe(false);
    expect(without.rows.find((r) => r.key === 'exactAlarms')).toMatchObject({ level: 'idle', ok: false, status: 'Not needed: no to-do has a remind time' });
    const withTimes = buildHealth({ status: snap({ exactAlarms: false }), remindTimes: true });
    expect(withTimes.amber).toBe(true);
    expect(withTimes.missing).toEqual(['exactAlarms']);
  });

  it('only recommends the battery exemption, never amber', () => {
    const h = buildHealth({ status: snap({ batteryUnrestricted: false, overlay: false }), remindTimes: true });
    expect(h.amber).toBe(false);
    expect(h.rows.find((r) => r.key === 'battery')).toMatchObject({ level: 'recommended', ok: false, fix: 'battery' });
  });

  it('opens the right settings page for each item', () => {
    const h = buildHealth({ status: allOk, remindTimes: true });
    expect(Object.fromEntries(h.rows.map((r) => [r.key, r.fix]))).toEqual({
      accessibility: 'accessibility',
      usage: 'usage',
      notificationAccess: 'notifications',
      admin: 'admin',
      notifications: 'appNotifications',
      exactAlarms: 'exactAlarms',
      battery: 'battery',
    });
  });

  it('shows the calm line only after an item has been missing for more than an hour', () => {
    const t0 = new Date(2026, 11, 12, 9, 0).getTime();
    const h = buildHealth({ status: snap({ usageAccess: false }), remindTimes: false });
    let since = trackMissing({}, h.missing, t0);
    expect(longMissing(h, since, t0 + HOUR)).toEqual([]);
    // Seen again later: the first-seen time stays.
    since = trackMissing(since, h.missing, t0 + 30 * 60_000);
    expect(since.usage).toBe(t0);
    const long = longMissing(h, since, t0 + HOUR + 1);
    expect(long.map((r) => r.key)).toEqual(['usage']);
    expect(calmLine(long)).toBe('Usage access is off, so sits in your meditation app aren’t counted.');
    // Fixed: the clock is dropped, and starts over if it goes missing again.
    since = trackMissing(since, [], t0 + 2 * HOUR);
    expect(since).toEqual({});
  });

  it('words the calm line for several items', () => {
    const t0 = 0;
    const h = buildHealth({ status: snap({ accessibilityRunning: false, notificationsAllowed: false }), remindTimes: true });
    const long = longMissing(h, trackMissing({}, h.missing, t0), t0 + 2 * HOUR);
    expect(calmLine(long)).toBe('Accessibility service isn’t running (and 1 more), so nothing is blocked.');
    expect(calmLine([])).toBeNull();
  });
});
