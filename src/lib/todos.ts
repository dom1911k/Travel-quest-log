/**
 * To-dos with their own rhythm: every day, on chosen weekdays, or every n days counted from the
 * last time. Pure (days are "YYYY-MM-DD" guard days, no clocks or time zones), so all of it can
 * be tested.
 */
import { addDays, daysBetween } from './trip';

export type Schedule =
  | { type: 'daily' }
  /** 0 = Sunday … 6 = Saturday. */
  | { type: 'weekdays'; days: number[] }
  /**
   * Every n days: first due on `start`, afterwards n days after the last tick. Ticking early
   * starts the count again from that day; missed, it stays due until ticked.
   */
  | {
      type: 'interval';
      n: number;
      start: string;
      /**
       * When `start` was chosen (epoch ms). A tick made before that, on a day before `start`,
       * doesn't move the first day: the choice in the editor wins. Unset: every tick counts.
       */
      setAt?: number;
    };

/** Before round 7: a fixed calendar rhythm and a floating one. Both are `interval` now. */
export type OldSchedule = { type: 'everyN'; n: number; anchor: string } | { type: 'afterDone'; n: number };

export type ShowOn = 'all' | 'workdays' | 'offdays';

export interface Todo {
  id: string;
  title: string;
  order: number;
  /** Deleting archives, so past days keep their ticks. */
  archived?: boolean;
  schedule: Schedule;
  showOn: ShowOn;
  /** Every day and weekdays: missed, it stays on the following days until done ("since yesterday"). */
  carryOver: boolean;
  /** "HH:MM": a quiet notification at that time on due days, if not done yet. */
  remindAt?: string;
  /** Can take a photo (the journal page). */
  photo?: boolean;
  /** The first day it can be due: the day it was made. */
  since: string;
}

/** Ticked days of one to-do: day → when it was ticked (epoch ms). */
export type Ticks = ReadonlyMap<string, number>;

/** How a to-do stands on one day. */
export interface TodoDay {
  /** Due today, or carried over from a missed day. */
  due: boolean;
  done: boolean;
  /** On the strip: due, or ticked today (an early tick stays visible so it can be unticked). */
  onStrip: boolean;
  /** Missed and still due since this day. */
  since?: string;
  /** The next day it's due after today, assuming nothing more is ticked. */
  next?: string;
}

/** How far back the rhythm is replayed. Rhythms are limited to 60 days, so this is enough. */
const LOOKBACK = 120;
const HORIZON = 400;
export const MAX_N = 60;

export function weekday(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function shown(t: Pick<Todo, 'showOn'>, day: string, workdays: Set<string>): boolean {
  if (t.showOn === 'workdays') return workdays.has(day);
  if (t.showOn === 'offdays') return !workdays.has(day);
  return true;
}

/** Every day and weekdays: is `day` one of its days? */
function onRhythm(s: Schedule, day: string): boolean {
  if (s.type === 'daily') return true;
  if (s.type === 'weekdays') return s.days.includes(weekday(day));
  return false;
}

type Interval = Extract<Schedule, { type: 'interval' }>;

/** Does this tick count for an interval (see `setAt`)? */
const counts = (s: Interval, day: string, at: number | undefined) => day >= s.start || !s.setAt || (at ?? 0) > s.setAt;

/** The day an interval is next due, from the ticks before `before`: n days after the last one, or `start`. */
export function intervalNext(s: Interval, ticks: Ticks, before: string): string {
  let last: string | undefined;
  for (const [day, at] of ticks) if (day < before && counts(s, day, at) && (!last || day > last)) last = day;
  return last ? addDays(last, Math.max(1, s.n)) : s.start;
}

/**
 * Walks the days from `from` to `until` with the ticks in `ticks`, calling `visit` for each.
 * Ticks after `today` are ignored, so the days after it show what happens if nothing more is
 * ticked. A tick only ever counts for its own day: it never hides a later one.
 */
function replay(
  t: Todo,
  from: string,
  until: string,
  today: string,
  ticks: Ticks,
  workdays: Set<string>,
  visit: (day: string, r: { due: boolean; done: boolean; since?: string }) => boolean | void,
) {
  const ticked = (day: string) => day <= today && ticks.has(day);
  const s = t.schedule;

  if (s.type === 'interval') {
    const n = Math.max(1, s.n);
    let due = intervalNext(s, ticks, from);
    // Missed before `from`: due since the first day it showed.
    let since: string | undefined;
    for (let d = due; d < from; d = addDays(d, 1)) {
      if (shown(t, d, workdays)) {
        since = d;
        break;
      }
    }
    for (let d = from; d <= until; d = addDays(d, 1)) {
      const isDue = d >= due && shown(t, d, workdays);
      const isDone = ticked(d);
      if (isDue && !since) since = d;
      if (visit(d, { due: isDue, done: isDone, since: isDue && !isDone && since && since < d ? since : undefined })) return;
      if (isDone && counts(s, d, ticks.get(d))) {
        due = addDays(d, n);
        since = undefined;
      }
    }
    return;
  }

  const start = t.since > addDays(from, -LOOKBACK) ? t.since : addDays(from, -LOOKBACK);
  let owed: string | undefined;
  for (let d = start; d <= until; d = addDays(d, 1)) {
    const sched = onRhythm(s, d) && shown(t, d, workdays);
    const isDone = ticked(d);
    const due = sched || !!owed;
    if (d >= from && visit(d, { due, done: isDone, since: owed && owed < d && !isDone ? owed : undefined })) return;
    if (isDone) owed = undefined;
    else if (sched && t.carryOver && !owed) owed = d;
  }
}

/** The to-do on `today`: due, done, carried over, and when it's next due. */
export function todoOn(t: Todo, today: string, ticks: Ticks, workdays: Set<string>): TodoDay {
  let out: TodoDay = { due: false, done: false, onStrip: false };
  replay(t, today, addDays(today, HORIZON), today, ticks, workdays, (day, r) => {
    if (day === today) {
      out = { due: r.due, done: r.done, onStrip: r.due || r.done, since: r.since };
      return;
    }
    if (r.due) {
      out.next = day;
      return true;
    }
  });
  return out;
}

/** `ticks` with today ticked too: what "Tick early" would make of it. */
export const withTick = (ticks: Ticks, day: string, at: number): Ticks => new Map([...ticks, [day, at]]);

/**
 * The days from `today` on (within `days`) when it's due, assuming nothing more is ticked
 * after today. For the native side, which posts reminders while the app is closed.
 */
export function dueDays(t: Todo, today: string, ticks: Ticks, workdays: Set<string>, days = 45): string[] {
  const out: string[] = [];
  replay(t, today, addDays(today, days - 1), today, ticks, workdays, (day, r) => {
    if (r.due) out.push(day);
  });
  return out;
}

/**
 * The next `count` due dates from `today`, as if it's ticked each time it's due: the preview in
 * the editor. A day already ticked today isn't "next".
 */
export function previewDates(t: Pick<Todo, 'schedule' | 'showOn'>, today: string, ticks: Ticks, workdays: Set<string>, count = 5): string[] {
  const out: string[] = [];
  const s = t.schedule;
  let due = s.type === 'interval' ? intervalNext(s, ticks, today) : '';
  for (let d = today, i = 0; out.length < count && i < HORIZON; d = addDays(d, 1), i++) {
    const tickedNow = d === today && ticks.has(today);
    if (s.type === 'interval') {
      const n = Math.max(1, s.n);
      if (d >= due && shown(t, d, workdays)) {
        if (!tickedNow) out.push(d);
        due = addDays(d, n);
      } else if (tickedNow && counts(s, d, ticks.get(d))) due = addDays(d, n);
    } else if (onRhythm(s, d) && shown(t, d, workdays) && !tickedNow) out.push(d);
  }
  return out;
}

// ---- From before round 7 ----

/**
 * "Every n days" (fixed) and "n days after the last time" (floating) are one rhythm now:
 * every n days from `start`, counted from the last tick. Ticks stay as they are.
 */
export function migrateTodo<T extends { schedule: Schedule | OldSchedule; since: string }>(t: T): T & { schedule: Schedule } {
  const s = t.schedule;
  if (s.type === 'everyN') return { ...t, schedule: { type: 'interval', n: Math.max(1, s.n), start: s.anchor } };
  if (s.type === 'afterDone') return { ...t, schedule: { type: 'interval', n: Math.max(1, s.n), start: t.since } };
  return t as T & { schedule: Schedule };
}

export const isOldSchedule = (s: { type: string }) => s.type === 'everyN' || s.type === 'afterDone';

// ---- Words ----

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dm = (day: string) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;

/** "since yesterday", "since Mon", or "since 3 Dec" for longer ago. */
export function sinceLabel(since: string, today: string): string {
  const n = daysBetween(since, today);
  if (n <= 1) return 'since yesterday';
  if (n < 7) return `since ${WD[weekday(since)]}`;
  return `since ${dm(since)}`;
}

/** "tomorrow", "on Thu", or "on 3 Dec" further out. */
export function nextLabel(next: string | undefined, today: string): string {
  if (!next) return 'not soon';
  const n = daysBetween(today, next);
  if (n === 1) return 'tomorrow';
  if (n < 7) return `on ${WD[weekday(next)]}`;
  return `on ${dm(next)}`;
}

/** The short form in "Not today: Pill (Tue)": "tomorrow", "Tue", or "3 Dec". */
export function nextShort(next: string | undefined, today: string): string | undefined {
  if (!next) return undefined;
  const n = daysBetween(today, next);
  if (n === 1) return 'tomorrow';
  if (n < 7) return WD[weekday(next)];
  return dm(next);
}

/** "Thu 10 Dec". */
export const previewLabel = (day: string) => `${WD[weekday(day)]} ${dm(day)}`;

/** "Tue 15", with the month when it isn't this month's ("Fri 1 Jan"). */
export function shortDate(day: string, today: string): string {
  return day.slice(0, 7) === today.slice(0, 7) ? `${WD[weekday(day)]} ${Number(day.slice(8))}` : previewLabel(day);
}

/**
 * The editor's preview, in words. Today first: "Next: today · Tue 15 · Thu 17 · Sat 19 · Mon 21".
 * A first day that isn't today, said plainly: "First time: tomorrow, Mon 14", then the rest.
 */
export function previewWords(dates: string[], today: string, first: boolean): { head: string; strong: string; tail: string; then?: string } {
  if (!dates.length) return { head: '', strong: 'Not in the next year', tail: '' };
  const [d0, ...rest] = dates;
  const others = rest.map((d) => shortDate(d, today)).join(' · ');
  if (d0 === today) return { head: 'Next:', strong: 'today', tail: others ? ` · ${others}` : '' };
  const head = first ? 'First time:' : 'Next:';
  const then = others ? `Then ${others}` : undefined;
  if (d0 === addDays(today, 1)) return { head, strong: 'tomorrow', tail: `, ${shortDate(d0, today)}`, then };
  return { head, strong: shortDate(d0, today), tail: '', then };
}

/** The line after saving: "Pill: due today", "Pill: first time tomorrow", "Pill: next Tue 15". */
export function savedWords(title: string, dates: string[], today: string, first: boolean): string {
  const d0 = dates[0];
  if (!d0) return `${title}: not due in the next year`;
  if (d0 === today) return `${title}: due today`;
  const when = d0 === addDays(today, 1) ? 'tomorrow' : shortDate(d0, today);
  return `${title}: ${first ? 'first time' : 'next'} ${when}`;
}

/** The rhythm in plain words, for the list in Settings. */
export function rhythmLabel(t: Pick<Todo, 'schedule' | 'showOn'>): string {
  const s = t.schedule;
  const base =
    s.type === 'daily'
      ? 'Every day'
      : s.type === 'interval'
        ? s.n <= 1
          ? 'Every day, counted from the last time'
          : `Every ${s.n} days`
        : s.days.length === 7
          ? 'Every day'
          : `On ${[1, 2, 3, 4, 5, 6, 0].filter((d) => s.days.includes(d)).map((d) => WD[d]).join(', ')}`;
  return t.showOn === 'workdays' ? `${base}, work days only` : t.showOn === 'offdays' ? `${base}, days off only` : base;
}

// ---- The built-ins (from the old habit strip) ----

export const JOURNAL = 'journal';

export function builtInTodos(since: string): Todo[] {
  const base = { schedule: { type: 'daily' } as Schedule, showOn: 'all' as ShowOn, carryOver: false, since };
  return [
    { ...base, id: 'moved', title: 'Moved 15 min', order: 0 },
    { ...base, id: JOURNAL, title: '1 journal page', order: 1, photo: true },
    { ...base, id: 'laptopPacked', title: 'Laptop stayed packed', order: 2, showOn: 'offdays' },
  ];
}

/** A day record from before round 4 (habit flags), and what's kept of it. */
export interface LegacyDay {
  day: string;
  moved?: boolean;
  journal?: boolean;
  laptopPacked?: boolean;
  journalAt?: number;
  done?: Record<string, number>;
}

/** Moves the old flags into `done` (the time it was ticked; noon if unknown). */
export function migrateDay<T extends LegacyDay>(d: T): T {
  if (d.moved === undefined && d.journal === undefined && d.laptopPacked === undefined) return d;
  const noon = new Date(`${d.day}T12:00`).getTime();
  const done = { ...(d.done ?? {}) };
  if (d.moved) done.moved ??= noon;
  if (d.journal) done[JOURNAL] ??= d.journalAt ?? noon;
  if (d.laptopPacked) done.laptopPacked ??= noon;
  const out = { ...d, done };
  delete out.moved;
  delete out.journal;
  delete out.laptopPacked;
  return out;
}

/** Ticks of one to-do (day → when), from day records. */
export function doneDaysOf(id: string, days: { day: string; done?: Record<string, number> }[]): Map<string, number> {
  const s = new Map<string, number>();
  for (const d of days) if (d.done?.[id]) s.set(d.day, d.done[id]);
  return s;
}

/** "HH:MM" → minutes after midnight, or undefined. */
export function minutesOf(hhmm?: string): number | undefined {
  const m = hhmm?.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : undefined;
}
