import { afterEach, describe, expect, it } from 'vitest';
import { builtInTodos, dueDays, migrateDay, nextLabel, previewDates, rhythmLabel, sinceLabel, todoOn, weekday, type Schedule, type Todo } from './todos';
import { addDays, dayKey } from './trip';

const WORK = new Set(['2026-12-16', '2026-12-17', '2026-12-23', '2026-12-24']);
const todo = (schedule: Schedule, o: Partial<Todo> = {}): Todo => ({
  id: 't',
  title: 'Pill',
  order: 0,
  schedule,
  showOn: 'all',
  carryOver: false,
  since: '2026-12-01',
  ...o,
});
const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));
/** The days in a range when the to-do is on the strip, with these ticks. */
const strip = (t: Todo, from: string, n: number, ticks: string[] = []) =>
  days(from, n).filter((d) => todoOn(t, d, new Set(ticks.filter((x) => x <= d)), WORK).onStrip);

describe('to-dos: fixed rhythm every n days', () => {
  const pill = todo({ type: 'everyN', n: 2, anchor: '2026-12-10' });

  it('is due on the anchor and every n days after, never before the anchor', () => {
    expect(strip(pill, '2026-12-06', 10)).toEqual(['2026-12-10', '2026-12-12', '2026-12-14']);
    // Dec 8 is on the rhythm by arithmetic, but before the anchor.
    expect(todoOn(pill, '2026-12-08', new Set(), WORK).due).toBe(false);
    expect(todoOn(pill, '2026-12-08', new Set(), WORK).next).toBe('2026-12-10');
    // Far out, the rhythm still holds.
    expect(todoOn(pill, '2027-01-09', new Set(), WORK).due).toBe(true);
    expect(todoOn(pill, '2027-01-10', new Set(), WORK).due).toBe(false);
  });

  it('a tick on a day off counts for the next due day; the rhythm does not move', () => {
    const ticks = ['2026-12-11'];
    expect(todoOn(pill, '2026-12-11', new Set(ticks), WORK)).toMatchObject({ due: false, done: true, onStrip: true });
    // Dec 12 is taken care of.
    expect(todoOn(pill, '2026-12-12', new Set(ticks), WORK)).toMatchObject({ due: false, onStrip: false, next: '2026-12-14' });
    expect(strip(pill, '2026-12-10', 7, ['2026-12-10', ...ticks])).toEqual(['2026-12-10', '2026-12-11', '2026-12-14', '2026-12-16']);
  });

  it('with carry-over, a missed day stays until it is done', () => {
    const p = { ...pill, carryOver: true };
    const r11 = todoOn(p, '2026-12-11', new Set(), WORK);
    expect(r11).toMatchObject({ due: true, since: '2026-12-10' });
    expect(sinceLabel(r11.since!, '2026-12-11')).toBe('since yesterday');
    const r13 = todoOn(p, '2026-12-13', new Set(), WORK);
    expect(sinceLabel(r13.since!, '2026-12-13')).toBe('since Thu');
    // Ticked on Dec 11: settled, and Dec 12 is due as usual.
    expect(todoOn(p, '2026-12-12', new Set(['2026-12-11']), WORK)).toMatchObject({ due: true, since: undefined });
    expect(todoOn(p, '2026-12-11', new Set(['2026-12-11']), WORK)).toMatchObject({ due: true, done: true, since: undefined });
    // Without carry-over, a missed day just passes.
    expect(todoOn(pill, '2026-12-11', new Set(), WORK)).toMatchObject({ due: false, next: '2026-12-12' });
  });
});

describe('to-dos: n days after the last time', () => {
  const t = todo({ type: 'afterDone', n: 3 }, { since: '2026-12-10' });

  it('is due on the first day, then n days after each tick, and stays due until done', () => {
    expect(todoOn(t, '2026-12-10', new Set(), WORK).due).toBe(true);
    const ticks = new Set(['2026-12-10']);
    expect(strip(t, '2026-12-10', 5, ['2026-12-10'])).toEqual(['2026-12-10', '2026-12-13', '2026-12-14']);
    const r = todoOn(t, '2026-12-15', ticks, WORK);
    expect(r).toMatchObject({ due: true, since: '2026-12-13' });
    expect(sinceLabel(r.since!, '2026-12-15')).toBe('since Sun');
    expect(todoOn(t, '2026-12-11', ticks, WORK).next).toBe('2026-12-13');
  });

  it('an early tick restarts the count', () => {
    const ticks = ['2026-12-10', '2026-12-12'];
    expect(todoOn(t, '2026-12-12', new Set(ticks), WORK)).toMatchObject({ due: false, done: true, onStrip: true, next: '2026-12-15' });
    expect(strip(t, '2026-12-13', 3, ticks)).toEqual(['2026-12-15']);
  });
});

describe('to-dos: weekdays, daily and where they show', () => {
  it('weekdays', () => {
    const t = todo({ type: 'weekdays', days: [1, 4] }); // Mon, Thu
    expect(strip(t, '2026-12-07', 7)).toEqual(['2026-12-07', '2026-12-10']);
    expect(weekday('2026-12-10')).toBe(4);
  });

  it('days off only and work days only follow the itinerary', () => {
    const laptop = builtInTodos('2026-12-01').find((x) => x.id === 'laptopPacked')!;
    expect(strip(laptop, '2026-12-15', 4)).toEqual(['2026-12-15', '2026-12-18']);
    const work = todo({ type: 'daily' }, { showOn: 'workdays' });
    expect(strip(work, '2026-12-15', 4)).toEqual(['2026-12-16', '2026-12-17']);
    // A fixed rhythm that falls on a work day skips it (it isn't missed, so nothing carries over).
    const t = todo({ type: 'everyN', n: 2, anchor: '2026-12-14' }, { showOn: 'offdays', carryOver: true });
    expect(strip(t, '2026-12-14', 6, ['2026-12-14', '2026-12-18'])).toEqual(['2026-12-14', '2026-12-18']);
  });
});

describe('to-dos across a time zone change', () => {
  const tz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = tz;
  });
  const scenario = () => {
    const ticks = new Set(['2026-12-08', '2026-12-10']);
    return [
      { type: 'daily' } as Schedule,
      { type: 'everyN', n: 2, anchor: '2026-12-08' } as Schedule,
      { type: 'afterDone', n: 3 } as Schedule,
      { type: 'weekdays', days: [2, 4] } as Schedule,
    ].map((s) => {
      const t = todo(s, { carryOver: true });
      return [dueDays(t, '2026-12-11', ticks, WORK, 10), previewDates(t, '2027-03-26', WORK, 4)];
    });
  };

  it('days are calendar days: Berlin and Tokyo agree, and a summer-time switch changes nothing', () => {
    process.env.TZ = 'Europe/Berlin';
    const berlin = scenario();
    // 03:30 in Berlin still belongs to the day before (the day starts at 04:00).
    expect(dayKey(Date.parse('2026-12-10T02:30:00Z'))).toBe('2026-12-09');
    process.env.TZ = 'Asia/Tokyo';
    expect(dayKey(Date.parse('2026-12-10T02:30:00Z'))).toBe('2026-12-10');
    expect(scenario()).toEqual(berlin);
    // Every 2 days across the Mar 28 switch in Berlin.
    process.env.TZ = 'Europe/Berlin';
    expect(previewDates(todo({ type: 'everyN', n: 2, anchor: '2027-03-26' }), '2027-03-26', WORK, 4)).toEqual(['2027-03-26', '2027-03-28', '2027-03-30', '2027-04-01']);
  });
});

describe('the editor preview', () => {
  it('shows the next five due dates', () => {
    expect(previewDates({ schedule: { type: 'everyN', n: 2, anchor: '2026-12-10' }, showOn: 'all' }, '2026-12-10', WORK)).toEqual([
      '2026-12-10',
      '2026-12-12',
      '2026-12-14',
      '2026-12-16',
      '2026-12-18',
    ]);
    expect(previewDates({ schedule: { type: 'afterDone', n: 3 }, showOn: 'all' }, '2026-12-10', WORK, 3)).toEqual(['2026-12-10', '2026-12-13', '2026-12-16']);
    expect(previewDates({ schedule: { type: 'daily' }, showOn: 'offdays' }, '2026-12-15', WORK, 3)).toEqual(['2026-12-15', '2026-12-18', '2026-12-19']);
    expect(rhythmLabel({ schedule: { type: 'weekdays', days: [4, 1] }, showOn: 'all' })).toBe('On Mon, Thu');
  });

  it('labels the next day', () => {
    expect(nextLabel('2026-12-11', '2026-12-10')).toBe('tomorrow');
    expect(nextLabel('2026-12-15', '2026-12-10')).toBe('on Tue');
    expect(nextLabel('2026-12-24', '2026-12-10')).toBe('on 24 Dec');
  });
});

describe('the native side: due days from today', () => {
  it('assumes nothing more is ticked after today', () => {
    const pill = todo({ type: 'everyN', n: 2, anchor: '2026-12-10' }, { carryOver: true });
    expect(dueDays(pill, '2026-12-10', new Set(), WORK, 4)).toEqual(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
    expect(dueDays(pill, '2026-12-10', new Set(['2026-12-10']), WORK, 5)).toEqual(['2026-12-10', '2026-12-12', '2026-12-13', '2026-12-14']);
  });
});

describe('migration from the old habit flags', () => {
  it('moves the flags into done and keeps the rest', () => {
    const at = Date.parse('2026-12-10T21:30:00+09:00');
    const d = migrateDay({ day: '2026-12-10', moved: true, journal: true, journalAt: at, laptopPacked: false, questId: 'q1' });
    expect(d).toEqual({ day: '2026-12-10', journalAt: at, questId: 'q1', done: { moved: new Date('2026-12-10T12:00').getTime(), journal: at } });
    const untouched = { day: '2026-12-11', questId: 'q2' };
    expect(migrateDay(untouched)).toBe(untouched);
  });

  it('creates the built-ins: the sit is not one of them', () => {
    const b = builtInTodos('2026-12-08');
    expect(b.map((t) => `${t.id}:${t.title}:${t.showOn}:${t.photo ?? false}`)).toEqual([
      'moved:Moved 15 min:all:false',
      'journal:1 journal page:all:true',
      'laptopPacked:Laptop stayed packed:offdays:false',
    ]);
  });
});
