import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BellRing, Camera, ChevronRight, GripVertical, Plus, Trash2 } from 'lucide-react';
import type { Nav } from '../App';
import { Button, Screen, Skeleton } from '../components/ui';
import { Sheet } from '../components/Sheet';
import { ask } from '../components/Confirm';
import { toast } from '../components/Toast';
import { archiveTodo, db, reorderTodos, saveTodo } from '../lib/db';
import { Guard } from '../lib/guard';
import { MAX_N, migrateTodo, nextShort, previewDates, previewLabel, previewWords, rhythmLabel, savedWords, sinceLabel, type Schedule, type ShowOn, type Ticks, type Todo, type TodoDay } from '../lib/todos';
import { addDays, afterMidnightNote } from '../lib/trip';
import { useGuardStatus } from '../lib/useGuardStatus';
import { useDayKey, useTrip } from '../lib/useToday';
import { useTodos } from '../lib/useTodos';

/** Settings → To-dos: add, rename, reorder and delete, each with its own rhythm. */
export function TodosScreen({ nav }: { nav: Nav }) {
  const todos = useLiveQuery(() => db.todos.orderBy('order').toArray(), []);
  const list = todos?.filter((t) => !t.archived).map((t) => migrateTodo(t));
  const today = useDayKey();
  const rows = useTodos(today)?.rows;
  const { status } = useGuardStatus();
  const notificationsOff = status?.notificationsAllowed === false;
  const [editing, setEditing] = useState<Todo | 'new' | null>(null);
  const rowOf = (id: string) => rows?.find((r) => r.todo.id === id);

  return (
    <Screen title="To-dos" onBack={nav.back}>
      <p className="px-1 text-[15px] text-ink-soft">
        Each with its own rhythm. Today shows only the ones due that day. The sit is the guard’s own and always comes first.
      </p>
      {!list ? (
        <Skeleton blocks={['h-16', 'h-16', 'h-16']} />
      ) : (
        <SortableList list={list} onOpen={setEditing} stateOf={(id) => rowOf(id)?.state} today={today} notificationsOff={notificationsOff} />
      )}
      <Button kind="outline" className="w-full" onClick={() => setEditing('new')}>
        <Plus size={18} /> Add to-do
      </Button>
      {editing && list && (
        <TodoSheet
          todo={editing === 'new' ? undefined : editing}
          ticks={editing === 'new' ? new Map() : (rowOf(editing.id)?.ticks ?? new Map())}
          all={list}
          notificationsOff={notificationsOff}
          onClose={() => setEditing(null)}
        />
      )}
    </Screen>
  );
}

/** The list, with a handle on each row to drag it up or down. */
/** "Reminder won't sound": shown with a remind time while Android's notifications for the app are off. */
function SilentReminder() {
  return (
    <p className="text-[13px] leading-snug text-kin">
      Reminder won’t sound: notifications are off ·{' '}
      <button onClick={() => void Guard.openSetting({ kind: 'appNotifications' })} className="min-h-8 font-semibold text-indigo underline underline-offset-2">
        Fix
      </button>
    </p>
  );
}

/** Where it stands today, for the list: "due today", "since yesterday", "next Tue". */
function standing(state: TodoDay | undefined, today: string): string {
  if (!state) return '';
  if (state.since && !state.done) return ` · ${sinceLabel(state.since, today)}`;
  if (state.due && !state.done) return ' · due today';
  const next = nextShort(state.next, today);
  return next ? ` · next ${next}` : '';
}

function SortableList({
  list,
  onOpen,
  stateOf,
  today,
  notificationsOff,
}: {
  list: Todo[];
  onOpen: (t: Todo) => void;
  stateOf: (id: string) => TodoDay | undefined;
  today: string;
  notificationsOff: boolean;
}) {
  const rows = useRef<(HTMLDivElement | null)[]>([]);
  const [drag, setDrag] = useState<{ from: number; startY: number; dy: number; h: number } | null>(null);
  const target = drag ? Math.max(0, Math.min(list.length - 1, drag.from + Math.round(drag.dy / drag.h))) : -1;

  const shift = (i: number) => {
    if (!drag || i === drag.from) return 0;
    if (drag.from < target && i > drag.from && i <= target) return -drag.h;
    if (drag.from > target && i < drag.from && i >= target) return drag.h;
    return 0;
  };

  const end = () => {
    if (drag && target !== drag.from) {
      const ids = list.map((t) => t.id);
      const [moved] = ids.splice(drag.from, 1);
      ids.splice(target, 0, moved);
      void reorderTodos(ids);
    }
    setDrag(null);
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-paper">
      {list.map((t, i) => (
        <div
          key={t.id}
          ref={(el) => {
            rows.current[i] = el;
          }}
          className={`relative flex items-stretch border-line bg-paper ${i > 0 ? 'border-t' : ''} ${drag?.from === i ? 'z-10 shadow-lg' : ''}`}
          style={{
            transform: `translateY(${drag?.from === i ? drag.dy : shift(i)}px)`,
            transition: drag?.from === i ? undefined : 'transform 150ms',
          }}
        >
          <button
            aria-label={`Move ${t.title}`}
            className="flex w-12 shrink-0 touch-none items-center justify-center text-ink-faint"
            onPointerDown={(e) => {
              (e.target as Element).setPointerCapture?.(e.pointerId);
              setDrag({ from: i, startY: e.clientY, dy: 0, h: rows.current[i]?.offsetHeight ?? 64 });
            }}
            onPointerMove={(e) => drag && setDrag({ ...drag, dy: e.clientY - drag.startY })}
            onPointerUp={end}
            onPointerCancel={end}
          >
            <GripVertical size={20} />
          </button>
          <div className="min-w-0 flex-1 py-2.5 pr-3">
            <button onClick={() => onOpen(t)} className="flex min-h-11 w-full min-w-0 items-center gap-2 text-left active:bg-line/40">
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] leading-snug">{t.title}</span>
                <span className="block text-[13px] text-ink-faint">
                  {rhythmLabel(t)}
                  {t.carryOver && t.schedule.type !== 'interval' ? ' · keeps until done' : ''}
                  {standing(stateOf(t.id), today)}
                </span>
              </span>
              {t.remindAt && (
                <span className="flex items-center gap-1 text-[13px] text-ink-faint">
                  <BellRing size={14} /> {t.remindAt}
                </span>
              )}
              {t.photo && <Camera size={15} className="text-ink-faint" />}
              <ChevronRight size={18} className="text-ink-faint" />
            </button>
            {t.remindAt && notificationsOff && <SilentReminder />}
          </div>
        </div>
      ))}
      {list.length === 0 && <p className="px-4 py-5 text-center text-[15px] text-ink-soft">No to-dos. Add one below.</p>}
    </div>
  );
}

type Kind = Schedule['type'];
type StartPick = 'today' | 'tomorrow' | 'date';
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Add or edit one to-do: a title, then the rhythm in plain words, with the next five days it's due. */
function TodoSheet({ todo, ticks, all, notificationsOff, onClose }: { todo?: Todo; ticks: Ticks; all: Todo[]; notificationsOff: boolean; onClose: () => void }) {
  // "Today" is the guard day: until 04:00 that's still the day before.
  const today = useDayKey();
  const tomorrow = addDays(today, 1);
  const { trip } = useTrip();
  const s = todo?.schedule;
  const [title, setTitle] = useState(todo?.title ?? '');
  const [kind, setKind] = useState<Kind>(s?.type ?? 'daily');
  const [n, setN] = useState(s?.type === 'interval' ? s.n : 2);
  const was = s?.type === 'interval' ? s.start : undefined;
  const [pick, setPick] = useState<StartPick>(!was || was === today ? 'today' : was === tomorrow ? 'tomorrow' : 'date');
  const [date, setDate] = useState(was ?? today);
  const [days, setDays] = useState<number[]>(s?.type === 'weekdays' ? s.days : []);
  const [showOn, setShowOn] = useState<ShowOn>(todo?.showOn ?? 'all');
  const [carryOver, setCarryOver] = useState(todo?.carryOver ?? false);
  const [remind, setRemind] = useState(todo?.remindAt ?? '');
  const [photo, setPhoto] = useState(todo?.photo ?? false);

  const start = pick === 'today' ? today : pick === 'tomorrow' ? tomorrow : date || today;
  // A first day chosen now wins over earlier ticks; one left as it was keeps counting from them.
  const startChosen = s?.type !== 'interval' || start !== s.start;
  const schedule: Schedule =
    kind === 'interval'
      ? {
          type: 'interval',
          n: Math.max(1, Math.min(MAX_N, n || 2)),
          start,
          ...(startChosen ? { setAt: Date.now() } : s?.type === 'interval' && s.setAt ? { setAt: s.setAt } : {}),
        }
      : kind === 'weekdays'
        ? { type: 'weekdays', days }
        : { type: 'daily' };
  const work = new Set(trip?.workdays ?? []);
  const preview = previewDates({ schedule, showOn }, today, ticks, work, 5);
  const first = !todo || (kind === 'interval' && startChosen);
  const words = previewWords(preview, today, first);
  const midnight = afterMidnightNote();
  const ok = title.trim().length > 0 && (kind !== 'weekdays' || days.length > 0);

  const save = async () => {
    const t: Todo = {
      id: todo?.id ?? `todo-${Date.now().toString(36)}`,
      title: title.trim(),
      order: todo?.order ?? Math.max(-1, ...all.map((x) => x.order)) + 1,
      schedule,
      showOn,
      carryOver: kind === 'interval' ? false : carryOver,
      remindAt: remind || undefined,
      photo,
      since: todo?.since ?? today,
    };
    await saveTodo(t);
    onClose();
    toast(savedWords(t.title, preview, today, first), 4000);
    // The first reminder time: exact alarms need Android's OK (else they may come a few minutes late).
    const firstTime = t.remindAt && !all.some((x) => x.remindAt && x.id !== t.id);
    if (firstTime && !(await Guard.exactAlarms()).allowed) {
      const yes = await ask({
        title: 'Reminders on the minute?',
        text: 'Android asks before an app may set exact alarms. With it, a reminder comes exactly at its time. Without it, it can come a few minutes late.',
        action: 'Allow exact alarms',
        cancel: 'Not now',
      });
      if (yes) await Guard.openExactAlarms();
    }
  };

  const remove = async () => {
    if (!todo) return;
    const yes = await ask({ title: `Delete “${todo.title}”?`, text: 'Past days keep their ticks.', action: 'Delete', danger: true, cancel: 'Keep it' });
    if (!yes) return;
    const undo = await archiveTodo(todo.id);
    onClose();
    toast('To-do deleted', { undo: () => void undo() });
  };

  const radio = (k: Kind, children: React.ReactNode) => (
    <label className={`flex min-h-12 items-center gap-3 rounded-xl border px-3 py-2 ${kind === k ? 'border-indigo bg-indigo-soft/50' : 'border-line'}`}>
      <input type="radio" name="rhythm" checked={kind === k} onChange={() => setKind(k)} className="h-5 w-5 shrink-0 accent-indigo" />
      <span className="flex flex-1 flex-wrap items-center gap-x-2 gap-y-1.5 text-[16px]">{children}</span>
    </label>
  );
  const chip = (on: boolean, label: React.ReactNode, onClick: () => void) => (
    <button
      onClick={(e) => {
        e.preventDefault();
        setKind('interval');
        onClick();
      }}
      className={`min-h-10 rounded-full border px-3 text-[14px] font-semibold ${on ? 'border-indigo bg-indigo-soft text-indigo' : 'border-line text-ink-soft'}`}
    >
      {label}
    </button>
  );
  const seg = (v: ShowOn, label: string) => (
    <button
      onClick={() => setShowOn(v)}
      className={`min-h-10 flex-1 rounded-full text-[14px] font-semibold ${showOn === v ? 'bg-paper text-indigo shadow-sm' : 'text-ink-soft'}`}
    >
      {label}
    </button>
  );
  const toggle = (on: boolean, set: (v: boolean) => void, label: string, hint?: string) => (
    <label className="flex min-h-12 items-center gap-3">
      <span className="min-w-0 flex-1">
        <span className="block text-[16px]">{label}</span>
        {hint && <span className="block text-[13px] leading-snug text-ink-faint">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.target.checked)} className="h-6 w-6 shrink-0 accent-indigo" />
    </label>
  );

  return (
    <Sheet title={todo ? 'Edit to-do' : 'New to-do'} onClose={onClose}>
      <div className="space-y-4 pb-4">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="What, e.g. Pill"
          aria-label="Title"
          className="min-h-12 w-full rounded-xl border border-line bg-white px-3 text-[16px] outline-none placeholder:text-ink-faint focus:border-indigo/50"
        />

        <div className="space-y-2">
          <p className="text-[13px] font-bold tracking-wider text-ink-faint">HOW OFTEN</p>
          {radio('daily', 'Every day')}
          {radio(
            'interval',
            <>
              <span className="flex items-center gap-2">
                Every
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_N}
                  aria-label="Every how many days"
                  value={n || ''}
                  onFocus={(e) => {
                    setKind('interval');
                    e.target.select();
                  }}
                  onChange={(e) => {
                    setKind('interval');
                    setN(Number(e.target.value));
                  }}
                  className="h-10 w-16 rounded-lg border border-line bg-white px-2 text-center text-[16px] tabular-nums outline-none focus:border-indigo/50"
                />
                {n === 1 ? 'day' : 'days'}
              </span>
              <span className="w-full text-[14px] text-ink-soft">First time:</span>
              <span className="flex flex-wrap gap-1.5">
                {chip(pick === 'today', `Today · ${previewLabel(today)}`, () => setPick('today'))}
                {chip(pick === 'tomorrow', `Tomorrow · ${previewLabel(tomorrow)}`, () => setPick('tomorrow'))}
                {chip(pick === 'date', pick === 'date' && date ? previewLabel(date) : 'Pick a date', () => setPick('date'))}
              </span>
              {kind === 'interval' && pick === 'date' && (
                <input
                  type="date"
                  aria-label="First time"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="h-10 rounded-lg border border-line bg-white px-2 text-[15px] outline-none focus:border-indigo/50"
                />
              )}
            </>,
          )}
          {radio(
            'weekdays',
            <>
              On
              <span className="flex flex-wrap gap-1">
                {WEEK.map((d) => (
                  <button
                    key={d}
                    onClick={(e) => {
                      e.preventDefault();
                      setKind('weekdays');
                      setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d]);
                    }}
                    className={`h-9 min-w-11 rounded-full border px-2 text-[13px] font-semibold ${days.includes(d) ? 'border-indigo bg-indigo-soft text-indigo' : 'border-line text-ink-soft'}`}
                  >
                    {WD[d]}
                  </button>
                ))}
              </span>
            </>,
          )}
          {midnight && <p className="px-1 text-[13px] leading-snug text-ink-faint">{midnight}</p>}
        </div>

        <div className="rounded-xl border border-indigo/25 bg-indigo-soft/40 px-3 py-3" aria-live="polite">
          <p className="text-[17px] leading-snug">
            {words.head && <span className="text-ink-soft">{words.head} </span>}
            <strong className="font-semibold text-indigo">{words.strong}</strong>
            <span className="text-ink-soft">{words.tail}</span>
          </p>
          {words.then && <p className="mt-0.5 text-[15px] text-ink-soft">{words.then}</p>}
          <p className="mt-1 text-[12px] text-ink-faint">
            {kind === 'interval' ? 'If you tick it each time it’s due. Ticking early counts from that day; missed, it stays until ticked.' : 'An early tick counts for that day only.'}
          </p>
        </div>

        <div className="space-y-1.5">
          <p className="text-[13px] font-bold tracking-wider text-ink-faint">SHOW ON</p>
          <div className="flex gap-1 rounded-full bg-line/60 p-1">
            {seg('all', 'All days')}
            {seg('workdays', 'Work days')}
            {seg('offdays', 'Days off')}
          </div>
        </div>

        <div className="divide-y divide-line">
          {kind !== 'interval' && toggle(carryOver, setCarryOver, 'Keep it until done', 'If I miss it, it stays on the next days, marked “since Mon”.')}
          <div className="py-1">
            <label className="flex min-h-12 items-center gap-3">
              <span className="min-w-0 flex-1">
                <span className="block text-[16px]">Reminder</span>
                <span className="block text-[13px] leading-snug text-ink-faint">A quiet notification on due days, if it isn’t ticked yet.</span>
              </span>
              {remind && (
                <input
                  type="time"
                  aria-label="Reminder time"
                  value={remind}
                  onChange={(e) => setRemind(e.target.value)}
                  className="min-h-11 rounded-xl border border-line bg-white px-2 text-[16px] tabular-nums outline-none focus:border-indigo/50"
                />
              )}
              <input type="checkbox" role="switch" checked={!!remind} onChange={(e) => setRemind(e.target.checked ? '09:00' : '')} className="h-6 w-6 shrink-0 accent-indigo" />
            </label>
            {remind && notificationsOff && <SilentReminder />}
          </div>
          {toggle(photo, setPhoto, 'Can take a photo', 'A camera next to the tick, like the journal page.')}
        </div>

        <Button className="w-full" disabled={!ok} onClick={() => void save()}>
          {todo ? 'Save' : 'Add'}
        </Button>
        {todo && (
          <button onClick={() => void remove()} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl text-[15px] font-semibold text-beni active:bg-beni/10">
            <Trash2 size={17} /> Delete
          </button>
        )}
      </div>
    </Sheet>
  );
}
