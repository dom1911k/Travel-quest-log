import { describe, expect, it } from 'vitest';
import { omiyageTotals, review, weekStart, type Omiyage } from './journal';
import { parseBackup } from './backup';
import type { LogEntry } from './guard';
import type { Quest } from './trip';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const q = (id: string, doneAt?: number, over: Partial<Quest> = {}): Quest => ({
  id,
  city: 'beppu',
  category: 'food',
  title: id,
  status: doneAt ? 'done' : 'open',
  doneAt,
  source: 'seed',
  addedAt: 0,
  ...over,
});

describe('weekly review', () => {
  it('weeks start on Monday', () => {
    expect(weekStart('2026-12-20')).toBe('2026-12-14'); // a Sunday
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
  });

  it('counts the week', () => {
    const e = (day: string, x: Partial<LogEntry>): LogEntry => ({ t: 0, day, tz: 'Asia/Tokyo', ...x }) as LogEntry;
    const log: LogEntry[] = [
      e('2026-12-14', { type: 'sit', method: 'auto' }),
      e('2026-12-14', { type: 'sit', method: 'timer' }),
      e('2026-12-16', { type: 'sit', method: 'manual', where: 'Fukusho-ji' }),
      e('2026-12-16', { type: 'window', minutes: 15 }),
      e('2026-12-17', { type: 'pass', outcome: 'granted', pkg: 'x', app: 'Chrome', reason: 'ferry timetable', waitMs: 60_000 }),
      e('2026-12-17', { type: 'pass', outcome: 'cancelled', pkg: 'x', app: 'Chrome', reason: 'just looking', waitMs: 180_000 }),
      e('2026-12-21', { type: 'sit', method: 'auto' }), // next week
    ];
    const quests = [
      q('sento', at(2026, 12, 15), { category: 'onsen' }),
      q('ramen', at(2026, 12, 18)),
      q('before', at(2026, 12, 13)),
    ];
    const r = review('2026-12-14', log, quests);
    expect(r.to).toBe('2026-12-20');
    expect(r.daysSat).toBe(2);
    expect(r.windows).toBe(1);
    expect(r.passes).toEqual([{ day: '2026-12-17', app: 'Chrome', reason: 'ferry timetable', waitMs: 60_000 }]);
    expect(r.passesCancelled).toBe(1);
    expect(r.questsDone.map((x) => x.id)).toEqual(['sento', 'ramen']);
    expect(r.onsen).toBe(1);
  });
});

describe('omiyage', () => {
  it('adds up what was spent and what is planned', () => {
    const o = (bought: boolean, cost?: number): Omiyage => ({ id: String(Math.random()), person: 'Mum', idea: 'tea', kind: 'tea', bought, cost, addedAt: 0 });
    expect(omiyageTotals([o(true, 1200), o(true), o(false, 800), o(false)])).toEqual({ spent: 1200, planned: 800, bought: 2, open: 2 });
  });
});

describe('backup files', () => {
  it('accepts an export and explains anything else', () => {
    const ok = { app: 'japan-quest', format: 1, exportedAt: 1, web: { quests: [], days: [], omiyage: [], meta: [] } };
    expect(parseBackup(JSON.stringify(ok)).format).toBe(1);
    expect(() => parseBackup('nope')).toThrow('isn’t JSON');
    expect(() => parseBackup(JSON.stringify({ quests: [] }))).toThrow('quests file');
    expect(() => parseBackup(JSON.stringify({ ...ok, format: 2 }))).toThrow('newer version');
  });
});
