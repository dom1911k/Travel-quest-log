/**
 * To-dos with their own rhythm: every day, every n days on a fixed rhythm, n days after the last
 * time, or on chosen weekdays. Pure (days are "YYYY-MM-DD" guard days, no clocks or time zones),
 * so all of it can be tested.
 */
import { addDays, daysBetween } from './trip';

export type Schedule =
  | { type: 'daily' }
  /** Fixed rhythm: due when (day − anchor) is a multiple of n, from the anchor on. */
  | { type: 'everyN'; n: number; anchor: string }
  /** Floating: due n days after the last time it was done, and on the first day. */
  | { type: 'afterDone'; n: number }
  /** 0 = Sunday … 6 = Saturday. */
  | { type: 'weekdays'; days: number[] };

export type ShowOn = 'all' | 'workdays' | 'offdays';

export interface Todo {
  id: string;
  title: string;
  order: number;
  /** Deleting archives, so past days keep their ticks. */
  archived?: boolean;
  schedule: Schedule;
  showOn: ShowOn;
  /** Missed: stays on the following days until done ("since yesterday"). */
  carryOver: boolean;
  /** "HH:MM": a quiet notification at that time on due days, if not done yet. */
  remindAt?: string;
  /** Can take a photo (the journal page). */
  photo?: boolean;
  /** The first day it can be due: the day it was made. */
  since: string;
}

/** How a to-do stands on one day. */
export interface TodoDay {
  /** Due today, or carried over from a missed day. */
  due: boolean;
  done: boolean;
  /** On the strip: due, or ticked today (an early tick stays visible so it can be unticked). */
  onStrip: boolean;
  /** Carried over (or, floating, overdue) since this day. */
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

/** Fixed rhythms only: is `day` one of its days? */
function onRhythm(s: Schedule, day: string): boolean {
  switch (s.type) {
    case 'daily':
      return true;
    case 'everyN': {
      if (day < s.anchor) return false;
      return daysBetween(s.anchor, day) % Math.max(1, s.n) === 0;
    }
    case 'weekdays':
      return s.days.includes(weekday(day));
    case 'afterDone':
      return false;
  }
}

const startOf = (t: Todo) => (t.schedule.type === 'everyN' && t.schedule.anchor > t.since ? t.schedule.anchor : t.since);

/**
 * Replays the rhythm from its start (at most LOOKBACK days back) to `until`, with the ticks in
 * `done`, and calls `visit` for each day from `from` on. Ticks after `today` are ignored, so
 * the days after it show what happens if nothing more is ticked.
 */
function replay(
  t: Todo,
  from: string,
  until: string,
  today: string,
  done: Set<string>,
  workdays: Set<string>,
  visit: (day: string, r: { due: boolean; done: boolean; since?: string; covered: boolean }) => boolean | void,
) {
  const start = startOf(t);
  let d = start > addDays(from, -LOOKBACK) ? start : addDays(from, -LOOKBACK);
  const ticked = (day: string) => day <= today && done.has(day);

  if (t.schedule.type === 'afterDone') {
    const n = Math.max(1, t.schedule.n);
    // The last tick before the replay starts.
    let last: string | undefined;
    for (const x of done) if (x < d && (!last || x > last)) last = x;
    let dueSince: string | undefined;
    for (; d <= until; d = addDays(d, 1)) {
      if (d < start) continue;
      const isDue = shown(t, d, workdays) && (last === undefined || daysBetween(last, d) >= n);
      const isDone = ticked(d);
      if (isDue && !dueSince) dueSince = d;
      if (d >= from && visit(d, { due: isDue, done: isDone, since: isDue && dueSince && dueSince < d ? dueSince : undefined, covered: false })) return;
      if (isDone) {
        last = d;
        dueSince = undefined;
      }
    }
    return;
  }

  let owed: string | undefined;
  let credit = false;
  for (; d <= until; d = addDays(d, 1)) {
    const sched = onRhythm(t.schedule, d) && shown(t, d, workdays);
    const isDone = ticked(d);
    const covered = sched && credit && !isDone;
    const due = (sched && !covered) || !!owed;
    if (d >= from && visit(d, { due, done: isDone || covered, since: owed && owed < d ? owed : undefined, covered })) return;
    if (sched) {
      if (isDone) {
        owed = undefined;
        credit = false;
      } else if (credit) credit = false;
      else if (t.carryOver && !owed) owed = d;
    } else if (isDone) {
      // A tick on an off day settles what's owed, or else counts for the next due day.
      if (owed) owed = undefined;
      else credit = true;
    }
  }
}

/** The to-do on `today`: due, done, carried over, and when it's next due. */
export function todoOn(t: Todo, today: string, done: Set<string>, workdays: Set<string>): TodoDay {
  let out: TodoDay = { due: false, done: false, onStrip: false };
  replay(t, today, addDays(today, HORIZON), today, done, workdays, (day, r) => {
    if (day === today) {
      // Covered by an early tick: taken care of, so not on the strip today.
      out = r.covered ? { due: false, done: false, onStrip: false } : { due: r.due, done: r.done, onStrip: r.due || r.done, since: r.done ? undefined : r.since };
      return;
    }
    if (r.due) {
      out.next = day;
      return true;
    }
  });
  return out;
}

/**
 * The days from `today` on (within `days`) when it's due, assuming nothing more is ticked
 * after today. For the native side, which posts reminders while the app is closed.
 */
export function dueDays(t: Todo, today: string, done: Set<string>, workdays: Set<string>, days = 45): string[] {
  const out: string[] = [];
  replay(t, today, addDays(today, days - 1), today, done, workdays, (day, r) => {
    if (r.due) out.push(day);
  });
  return out;
}

/**
 * The next `count` due dates from `from`, as if it's done each time it's due: the preview in the
 * editor ("every 2 days from Dec 10" → Dec 10, 12, 14, 16, 18).
 */
export function previewDates(t: Pick<Todo, 'schedule' | 'showOn'>, from: string, workdays: Set<string>, count = 5): string[] {
  const out: string[] = [];
  const s = t.schedule;
  let last: string | undefined;
  for (let d = from, i = 0; out.length < count && i < HORIZON; d = addDays(d, 1), i++) {
    if (!shown(t, d, workdays)) continue;
    const due = s.type === 'afterDone' ? last === undefined || daysBetween(last, d) >= Math.max(1, s.n) : onRhythm(s, d);
    if (due) {
      out.push(d);
      last = d;
    }
  }
  return out;
}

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

/** "Thu 10 Dec" for the preview. */
export const previewLabel = (day: string) => `${WD[weekday(day)]} ${dm(day)}`;

/** The rhythm in plain words, for the list in Settings. */
export function rhythmLabel(t: Pick<Todo, 'schedule' | 'showOn'>): string {
  const s = t.schedule;
  const base =
    s.type === 'daily'
      ? 'Every day'
      : s.type === 'everyN'
        ? `Every ${s.n} days from ${dm(s.anchor)}`
        : s.type === 'afterDone'
          ? `${s.n} ${s.n === 1 ? 'day' : 'days'} after the last time`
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

/** Ticked days of one to-do, from day records. */
export function doneDaysOf(id: string, days: { day: string; done?: Record<string, number> }[]): Set<string> {
  const s = new Set<string>();
  for (const d of days) if (d.done?.[id]) s.add(d.day);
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
