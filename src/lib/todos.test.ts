import { afterEach, describe, expect, it } from 'vitest';
import {
  builtInTodos,
  dueDays,
  migrateDay,
  migrateTodo,
  nextLabel,
  nextShort,
  previewDates,
  previewWords,
  rhythmLabel,
  savedWords,
  sinceLabel,
  todoOn,
  weekday,
  withTick,
  type Schedule,
  type Ticks,
  type Todo,
} from './todos';
import { addDays, afterMidnight, afterMidnightNote, dayKey, guardDateLabel } from './trip';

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
/** Ticks on these days, each at 09:00 that day. */
const T = (...ds: string[]): Ticks => new Map(ds.map((d) => [d, new Date(`${d}T09:00`).getTime()]));
const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));
/** The days in a range when the to-do is on the strip, with these ticks (each seen on its own day). */
const strip = (t: Todo, from: string, n: number, ticks: string[] = []) => days(from, n).filter((d) => todoOn(t, d, T(...ticks.filter((x) => x <= d)), WORK).onStrip);
/** The days it's due, ticked on each due day: what the pill-taker sees. */
const dueSeen = (t: Todo, from: string, n: number, extra: string[] = []) => {
  const ticks: string[] = [];
  const out: string[] = [];
  for (const d of days(from, n)) {
    const r = todoOn(t, d, T(...ticks, ...extra.filter((x) => x <= d)), WORK);
    if (r.due) {
      out.push(d);
      ticks.push(d);
    }
  }
  return out;
};

describe('to-dos: every n days, counted from the last time', () => {
  const pill = todo({ type: 'interval', n: 2, start: '2026-12-12' });

  it('is due on its first day, not before', () => {
    expect(todoOn(pill, '2026-12-11', T(), WORK)).toMatchObject({ due: false, onStrip: false, next: '2026-12-12' });
    expect(todoOn(pill, '2026-12-12', T(), WORK)).toMatchObject({ due: true, onStrip: true, since: undefined });
  });

  it('then n days after each tick', () => {
    expect(dueSeen(pill, '2026-12-10', 10)).toEqual(['2026-12-12', '2026-12-14', '2026-12-16', '2026-12-18']);
    expect(todoOn(pill, '2026-12-12', T('2026-12-12'), WORK)).toMatchObject({ due: true, done: true, next: '2026-12-14' });
  });

  it('the reported case: first day the 12th, ticked on the 13th, so next on the 15th (not the 14th or 16th)', () => {
    const r13 = todoOn(pill, '2026-12-13', T('2026-12-13'), WORK);
    expect(r13).toMatchObject({ done: true, onStrip: true, next: '2026-12-15' });
    expect(todoOn(pill, '2026-12-14', T('2026-12-13'), WORK)).toMatchObject({ due: false, onStrip: false, next: '2026-12-15' });
    expect(todoOn(pill, '2026-12-15', T('2026-12-13'), WORK)).toMatchObject({ due: true, since: undefined });
    // Ticked on the 12th as well (early, a day apart): the 13th's tick still counts from the 13th.
    expect(todoOn(pill, '2026-12-14', T('2026-12-12', '2026-12-13'), WORK)).toMatchObject({ due: false, next: '2026-12-15' });
  });

  it('ticking early starts the count again from that day, and never hides the day it was due', () => {
    // Due on the 14th; ticked a day early on the 13th: next is the 15th.
    expect(todoOn(pill, '2026-12-13', T('2026-12-12', '2026-12-13'), WORK)).toMatchObject({ due: false, done: true, onStrip: true, next: '2026-12-15' });
    expect(dueSeen(pill, '2026-12-12', 8, ['2026-12-13'])).toEqual(['2026-12-12', '2026-12-15', '2026-12-17', '2026-12-19']);
  });

  it('missed, it stays due ("since …") until ticked, without a carry-over switch', () => {
    const r13 = todoOn(pill, '2026-12-13', T(), WORK);
    expect(r13).toMatchObject({ due: true, done: false, onStrip: true, since: '2026-12-12' });
    expect(sinceLabel(r13.since!, '2026-12-13')).toBe('since yesterday');
    const r16 = todoOn(pill, '2026-12-16', T(), WORK);
    expect(r16).toMatchObject({ due: true, since: '2026-12-12' });
    expect(sinceLabel(r16.since!, '2026-12-16')).toBe('since Sat');
    // Ticked on the 16th: done, and next on the 18th.
    expect(todoOn(pill, '2026-12-16', T('2026-12-16'), WORK)).toMatchObject({ due: true, done: true, since: undefined, next: '2026-12-18' });
  });

  it('unticking puts it back as it was', () => {
    const before = todoOn(pill, '2026-12-13', T(), WORK);
    todoOn(pill, '2026-12-13', T('2026-12-13'), WORK);
    expect(todoOn(pill, '2026-12-13', T(), WORK)).toEqual(before);
    // Ticked early and unticked: due on the 14th again.
    expect(todoOn(pill, '2026-12-13', T('2026-12-12'), WORK)).toMatchObject({ due: false, next: '2026-12-14' });
  });

  it('a first day chosen after a tick wins over that tick; a tick after the choice counts again', () => {
    const chose = new Date('2026-12-13T10:00').getTime();
    const p = todo({ type: 'interval', n: 2, start: '2026-12-14', setAt: chose });
    // Ticked at 09:00 on the 13th, then the first day set to tomorrow at 10:00: tomorrow it is.
    expect(todoOn(p, '2026-12-13', T('2026-12-13'), WORK)).toMatchObject({ done: true, next: '2026-12-14' });
    // Ticked early after choosing (at 11:00): the count starts from the 13th.
    const later = new Map([['2026-12-13', new Date('2026-12-13T11:00').getTime()]]);
    expect(todoOn(p, '2026-12-13', later, WORK)).toMatchObject({ done: true, next: '2026-12-15' });
  });

  it('skips days it doesn’t show on, without a "since"', () => {
    const p = todo({ type: 'interval', n: 2, start: '2026-12-14' }, { showOn: 'offdays' });
    // Dec 16 and 17 are work days: due on the 18th instead.
    expect(todoOn(p, '2026-12-16', T('2026-12-14'), WORK)).toMatchObject({ due: false, next: '2026-12-18' });
    expect(todoOn(p, '2026-12-18', T('2026-12-14'), WORK)).toMatchObject({ due: true, since: undefined });
  });
});

describe('to-dos: every day and weekdays', () => {
  it('weekdays', () => {
    const t = todo({ type: 'weekdays', days: [1, 4] }); // Mon, Thu
    expect(strip(t, '2026-12-07', 7)).toEqual(['2026-12-07', '2026-12-10']);
    expect(weekday('2026-12-10')).toBe(4);
  });

  it('an early tick counts for that day only and never hides a later one', () => {
    const t = todo({ type: 'weekdays', days: [1, 4] });
    // Ticked on Wed 9: Thu 10 is still due.
    expect(todoOn(t, '2026-12-09', T('2026-12-09'), WORK)).toMatchObject({ due: false, done: true, onStrip: true, next: '2026-12-10' });
    expect(todoOn(t, '2026-12-10', T('2026-12-09'), WORK)).toMatchObject({ due: true, done: false, onStrip: true });
    expect(strip(t, '2026-12-07', 7, ['2026-12-09'])).toEqual(['2026-12-07', '2026-12-09', '2026-12-10']);
    const daily = todo({ type: 'daily' }, { showOn: 'offdays' });
    // Dec 16 is a work day: ticked anyway, Dec 18 is still due.
    expect(todoOn(daily, '2026-12-18', T('2026-12-16'), WORK)).toMatchObject({ due: true, done: false });
  });

  it('with carry-over, a missed day stays until it is done', () => {
    const t = todo({ type: 'weekdays', days: [1, 4] }, { carryOver: true, since: '2026-12-07' });
    const r = todoOn(t, '2026-12-09', T(), WORK);
    expect(r).toMatchObject({ due: true, since: '2026-12-07' });
    expect(sinceLabel(r.since!, '2026-12-09')).toBe('since Mon');
    // Ticked on Wed 9: settled, and Thu 10 is due as usual.
    expect(todoOn(t, '2026-12-10', T('2026-12-09'), WORK)).toMatchObject({ due: true, since: undefined });
    // Without carry-over, a missed day just passes.
    expect(todoOn(todo({ type: 'weekdays', days: [1, 4] }), '2026-12-09', T(), WORK)).toMatchObject({ due: false, next: '2026-12-10' });
  });

  it('days off only and work days only follow the itinerary', () => {
    const laptop = builtInTodos('2026-12-01').find((x) => x.id === 'laptopPacked')!;
    expect(strip(laptop, '2026-12-15', 4)).toEqual(['2026-12-15', '2026-12-18']);
    const work = todo({ type: 'daily' }, { showOn: 'workdays' });
    expect(strip(work, '2026-12-15', 4)).toEqual(['2026-12-16', '2026-12-17']);
  });
});

describe('moving the old rhythms to "every n days"', () => {
  it('a fixed rhythm starts on its anchor; a floating one on the day it was made; ticks stay', () => {
    expect(migrateTodo(todo({ type: 'everyN', n: 2, anchor: '2026-12-12' } as never)).schedule).toEqual({ type: 'interval', n: 2, start: '2026-12-12' });
    expect(migrateTodo(todo({ type: 'afterDone', n: 3 } as never, { since: '2026-12-10' })).schedule).toEqual({ type: 'interval', n: 3, start: '2026-12-10' });
    const daily = todo({ type: 'daily' });
    expect(migrateTodo(daily)).toBe(daily);
  });

  it('the reported to-do (every 2 days from the 12th, nothing ticked) is due today, since yesterday', () => {
    const fin = migrateTodo(todo({ type: 'everyN', n: 2, anchor: '2026-12-12' } as never, { title: 'Finasteride', since: '2026-12-12' }));
    const r = todoOn(fin, '2026-12-13', T(), WORK);
    expect(r).toMatchObject({ due: true, onStrip: true, since: '2026-12-12' });
    expect(sinceLabel(r.since!, '2026-12-13')).toBe('since yesterday');
    // Taken today: next on the 15th.
    expect(todoOn(fin, '2026-12-13', T('2026-12-13'), WORK).next).toBe('2026-12-15');
    // An old fixed rhythm with an early tick (the 12th and 13th ticked): the 15th, no longer the 16th.
    expect(todoOn(fin, '2026-12-14', T('2026-12-12', '2026-12-13'), WORK).next).toBe('2026-12-15');
  });
});

describe('the editor', () => {
  const p = { schedule: { type: 'interval', n: 2, start: '2026-12-13' } as Schedule, showOn: 'all' as const };

  it('previews the next five, as if ticked each time', () => {
    expect(previewDates(p, '2026-12-13', T(), WORK)).toEqual(['2026-12-13', '2026-12-15', '2026-12-17', '2026-12-19', '2026-12-21']);
    expect(previewWords(previewDates(p, '2026-12-13', T(), WORK), '2026-12-13', true)).toEqual({ head: 'Next:', strong: 'today', tail: ' · Tue 15 · Thu 17 · Sat 19 · Mon 21' });
    // Ticked today already: next counts from today.
    expect(previewDates(p, '2026-12-13', T('2026-12-13'), WORK, 2)).toEqual(['2026-12-15', '2026-12-17']);
    // Overdue: today.
    expect(previewDates({ ...p, schedule: { type: 'interval', n: 2, start: '2026-12-10' } }, '2026-12-13', T(), WORK, 2)).toEqual(['2026-12-13', '2026-12-15']);
    expect(previewDates({ schedule: { type: 'daily' }, showOn: 'offdays' }, '2026-12-15', T(), WORK, 3)).toEqual(['2026-12-15', '2026-12-18', '2026-12-19']);
  });

  it('says plainly when the first time isn’t today', () => {
    const tomorrow = previewDates({ ...p, schedule: { type: 'interval', n: 2, start: '2026-12-14' } }, '2026-12-13', T(), WORK);
    expect(previewWords(tomorrow, '2026-12-13', true)).toEqual({ head: 'First time:', strong: 'tomorrow', tail: ', Mon 14', then: 'Then Wed 16 · Fri 18 · Sun 20 · Tue 22' });
    const later = previewDates({ ...p, schedule: { type: 'interval', n: 3, start: '2026-12-30' } }, '2026-12-13', T(), WORK, 3);
    expect(previewWords(later, '2026-12-13', true)).toEqual({ head: 'First time:', strong: 'Wed 30', tail: '', then: 'Then Sat 2 Jan · Tue 5 Jan' });
    expect(previewWords([], '2026-12-13', true).strong).toBe('Not in the next year');
  });

  it('says where it stands after saving', () => {
    expect(savedWords('Finasteride', ['2026-12-13'], '2026-12-13', true)).toBe('Finasteride: due today');
    expect(savedWords('Finasteride', ['2026-12-14'], '2026-12-13', true)).toBe('Finasteride: first time tomorrow');
    expect(savedWords('Finasteride', ['2026-12-15'], '2026-12-13', false)).toBe('Finasteride: next Tue 15');
  });

  it('labels the rhythm and the next day', () => {
    expect(rhythmLabel({ schedule: { type: 'weekdays', days: [4, 1] }, showOn: 'all' })).toBe('On Mon, Thu');
    expect(rhythmLabel(p)).toBe('Every 2 days');
    expect(nextLabel('2026-12-11', '2026-12-10')).toBe('tomorrow');
    expect(nextLabel('2026-12-15', '2026-12-10')).toBe('on Tue');
    expect(nextLabel('2026-12-24', '2026-12-10')).toBe('on 24 Dec');
    expect(nextShort('2026-12-15', '2026-12-13')).toBe('Tue');
    expect(nextShort('2026-12-14', '2026-12-13')).toBe('tomorrow');
    expect(nextShort(undefined, '2026-12-13')).toBeUndefined();
  });

  it('"Tick early" says when it’s next due', () => {
    const t = todo(p.schedule);
    const at = new Date('2026-12-13T09:00').getTime();
    // Not due before the 13th… ticked early on the 12th: next on the 14th.
    expect(todoOn(todo({ type: 'interval', n: 2, start: '2026-12-13' }), '2026-12-12', withTick(T(), '2026-12-12', at), WORK).next).toBe('2026-12-14');
    expect(todoOn(t, '2026-12-13', withTick(T(), '2026-12-13', at), WORK).next).toBe('2026-12-15');
  });
});

describe('the day boundary (04:00), in the time zone the tests run in', () => {
  const at = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m).getTime();

  it('00:30 and 03:59 still belong to the day before; 04:00 and 23:59 to their own', () => {
    expect([at(13, 0, 30), at(13, 3, 59), at(13, 4, 0), at(13, 23, 59)].map((x) => dayKey(x))).toEqual(['2026-12-12', '2026-12-12', '2026-12-13', '2026-12-13']);
  });

  it('Today’s header shows the guard day, and says so after midnight', () => {
    expect(guardDateLabel(at(13, 0, 30))).toBe('Saturday 12 December · after midnight');
    expect(guardDateLabel(at(13, 3, 59))).toBe('Saturday 12 December · after midnight');
    expect(guardDateLabel(at(13, 4, 0))).toBe('Sunday 13 December');
    expect(guardDateLabel(at(13, 23, 59))).toBe('Sunday 13 December');
  });

  it('the editor’s "Today" is the guard day, with one quiet line until 04:00', () => {
    expect(afterMidnightNote(at(13, 0, 30))).toBe('It’s after midnight. Until 04:00 the app still counts this as Sat 12 Dec.');
    expect(afterMidnight(at(13, 3, 59))).toBe(true);
    expect(afterMidnightNote(at(13, 4, 0))).toBeUndefined();
    expect(afterMidnightNote(at(13, 23, 59))).toBeUndefined();
    // A to-do made at 00:30 on Sunday, "first time: today": due Saturday's guard day, which is still today.
    const made = at(13, 0, 30);
    const today = dayKey(made);
    const t = todo({ type: 'interval', n: 2, start: today, setAt: made }, { since: today });
    expect(previewWords(previewDates(t, today, T(), WORK, 2), today, true)).toEqual({ head: 'Next:', strong: 'today', tail: ' · Mon 14' });
    // After 04:00 the same to-do is "since yesterday", never "starting tomorrow".
    expect(todoOn(t, dayKey(at(13, 7, 27)), T(), WORK)).toMatchObject({ due: true, since: '2026-12-12' });
  });
});

describe('to-dos across a time zone change', () => {
  const tz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = tz;
  });
  const scenario = () => {
    const ticks = T('2026-12-08', '2026-12-10');
    return [
      { type: 'daily' } as Schedule,
      { type: 'interval', n: 2, start: '2026-12-08' } as Schedule,
      { type: 'weekdays', days: [2, 4] } as Schedule,
    ].map((s) => {
      const t = todo(s, { carryOver: true });
      return [dueDays(t, '2026-12-11', ticks, WORK, 10), previewDates(t, '2027-03-26', T(), WORK, 4)];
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
    expect(previewDates(todo({ type: 'interval', n: 2, start: '2027-03-26' }), '2027-03-26', T(), WORK, 4)).toEqual(['2027-03-26', '2027-03-28', '2027-03-30', '2027-04-01']);
  });
});

describe('the native side: due days from today', () => {
  it('assumes nothing more is ticked after today (missed stays due)', () => {
    const pill = todo({ type: 'interval', n: 2, start: '2026-12-10' });
    expect(dueDays(pill, '2026-12-10', T(), WORK, 4)).toEqual(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
    expect(dueDays(pill, '2026-12-10', T('2026-12-10'), WORK, 5)).toEqual(['2026-12-10', '2026-12-12', '2026-12-13', '2026-12-14']);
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
