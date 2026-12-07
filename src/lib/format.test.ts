import { describe, expect, it } from 'vitest';
import { countdown, hhmm, parseHhmm } from './format';
import { describeEntry } from '../screens/GuardLogScreen';

describe('countdown', () => {
  it('rounds up to whole seconds and never goes negative', () => {
    expect(countdown(0)).toBe('0:00');
    expect(countdown(-5000)).toBe('0:00');
    expect(countdown(59_001)).toBe('1:00');
    expect(countdown(3 * 60_000)).toBe('3:00');
    expect(countdown(3_723_000)).toBe('1:02:03');
  });
});

describe('hhmm / parseHhmm', () => {
  it('round-trips evening start times', () => {
    expect(hhmm(18 * 60)).toBe('18:00');
    expect(hhmm(65)).toBe('01:05');
    expect(parseHhmm('18:30')).toBe(18 * 60 + 30);
    expect(parseHhmm('7:05')).toBe(7 * 60 + 5);
    expect(parseHhmm('24:00')).toBeNull();
    expect(parseHhmm('')).toBeNull();
  });
});

describe('describeEntry', () => {
  const base = { t: 0, day: '2026-12-10', tz: 'Asia/Tokyo' };
  it('shows the reason and the wait of every pass', () => {
    const d = describeEntry({ ...base, type: 'pass', outcome: 'granted', pkg: 'x', app: 'YouTube', reason: 'Ferry timetable', waitMs: 180_000 });
    expect(d.title).toBe('Emergency pass: YouTube');
    expect(d.detail).toBe('Waited 3:00. “Ferry timetable”');
    const c = describeEntry({ ...base, type: 'pass', outcome: 'cancelled', pkg: 'x', app: 'Chrome', reason: 'Look something up', waitMs: 60_000, waitedMs: 20_000 });
    expect(c.detail).toBe('Left after 0:20 of 1:00. “Look something up”');
  });
  it('names the sit method', () => {
    expect(describeEntry({ ...base, type: 'sit', method: 'auto', app: 'Insight Timer', minutes: 18 }).detail).toBe('Insight Timer, 18 min');
    expect(describeEntry({ ...base, type: 'sit', method: 'manual', where: 'Nanzen-ji garden' }).title).toBe('Sit without the phone');
  });
});
