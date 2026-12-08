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
import { MAX_N, previewDates, previewLabel, rhythmLabel, type Schedule, type ShowOn, type Todo } from '../lib/todos';
import { useDayKey, useTrip } from '../lib/useToday';

/** Settings → To-dos: add, rename, reorder and delete, each with its own rhythm. */
export function TodosScreen({ nav }: { nav: Nav }) {
  const todos = useLiveQuery(() => db.todos.orderBy('order').toArray(), []);
  const list = todos?.filter((t) => !t.archived);
  const [editing, setEditing] = useState<Todo | 'new' | null>(null);

  return (
    <Screen title="To-dos" onBack={nav.back}>
      <p className="px-1 text-[15px] text-ink-soft">
        Each with its own rhythm. Today shows only the ones due that day. The sit is the guard’s own and always comes first.
      </p>
      {!list ? <Skeleton blocks={['h-16', 'h-16', 'h-16']} /> : <SortableList list={list} onOpen={setEditing} />}
      <Button kind="outline" className="w-full" onClick={() => setEditing('new')}>
        <Plus size={18} /> Add to-do
      </Button>
      {editing && list && (
        <TodoSheet todo={editing === 'new' ? undefined : editing} all={list} onClose={() => setEditing(null)} />
      )}
    </Screen>
  );
}

/** The list, with a handle on each row to drag it up or down. */
function SortableList({ list, onOpen }: { list: Todo[]; onOpen: (t: Todo) => void }) {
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
          <button onClick={() => onOpen(t)} className="flex min-h-16 min-w-0 flex-1 items-center gap-2 py-2.5 pr-3 text-left active:bg-line/40">
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] leading-snug">{t.title}</span>
              <span className="block text-[13px] text-ink-faint">
                {rhythmLabel(t)}
                {t.carryOver ? ' · keeps until done' : ''}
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
        </div>
      ))}
      {list.length === 0 && <p className="px-4 py-5 text-center text-[15px] text-ink-soft">No to-dos. Add one below.</p>}
    </div>
  );
}

type Kind = Schedule['type'];
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Add or edit one to-do: a title, then the rhythm in plain words, with the next five days it's due. */
function TodoSheet({ todo, all, onClose }: { todo?: Todo; all: Todo[]; onClose: () => void }) {
  const today = useDayKey();
  const { trip } = useTrip();
  const s = todo?.schedule;
  const [title, setTitle] = useState(todo?.title ?? '');
  const [kind, setKind] = useState<Kind>(s?.type ?? 'daily');
  const [n, setN] = useState(s?.type === 'everyN' || s?.type === 'afterDone' ? s.n : 2);
  const [anchor, setAnchor] = useState(s?.type === 'everyN' ? s.anchor : today);
  const [after, setAfter] = useState(s?.type === 'afterDone' ? s.n : 3);
  const [days, setDays] = useState<number[]>(s?.type === 'weekdays' ? s.days : []);
  const [showOn, setShowOn] = useState<ShowOn>(todo?.showOn ?? 'all');
  const [carryOver, setCarryOver] = useState(todo?.carryOver ?? false);
  const [remind, setRemind] = useState(todo?.remindAt ?? '');
  const [photo, setPhoto] = useState(todo?.photo ?? false);

  const schedule: Schedule =
    kind === 'everyN'
      ? { type: 'everyN', n: Math.max(2, Math.min(MAX_N, n || 2)), anchor: anchor || today }
      : kind === 'afterDone'
        ? { type: 'afterDone', n: Math.max(1, Math.min(MAX_N, after || 1)) }
        : kind === 'weekdays'
          ? { type: 'weekdays', days }
          : { type: 'daily' };
  const work = new Set(trip?.workdays ?? []);
  const start = kind === 'everyN' && schedule.type === 'everyN' && schedule.anchor > today ? schedule.anchor : today;
  const preview = previewDates({ schedule, showOn }, start, work, 5);
  const ok = title.trim().length > 0 && (kind !== 'weekdays' || days.length > 0);

  const save = async () => {
    const t: Todo = {
      id: todo?.id ?? `todo-${Date.now().toString(36)}`,
      title: title.trim(),
      order: todo?.order ?? Math.max(-1, ...all.map((x) => x.order)) + 1,
      schedule,
      showOn,
      carryOver,
      remindAt: remind || undefined,
      photo,
      since: todo?.since ?? today,
    };
    await saveTodo(t);
    onClose();
    // The first reminder time: exact alarms need Android's OK (else they may come a few minutes late).
    const first = t.remindAt && !all.some((x) => x.remindAt && x.id !== t.id);
    if (first && !(await Guard.exactAlarms()).allowed) {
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
      <span className="flex flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-[16px]">{children}</span>
    </label>
  );
  // Typing in an option's field picks that option.
  const num = (k: Kind, value: number, set: (v: number) => void, min: number, label: string) => (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      max={MAX_N}
      aria-label={label}
      value={value || ''}
      onFocus={(e) => {
        setKind(k);
        e.target.select();
      }}
      onChange={(e) => {
        setKind(k);
        set(Number(e.target.value));
      }}
      className="h-10 w-16 rounded-lg border border-line bg-white px-2 text-center text-[16px] tabular-nums outline-none focus:border-indigo/50"
    />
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
            'everyN',
            <>
              Every {num('everyN', n, setN, 2, 'Every how many days')} days, starting
              <input
                type="date"
                aria-label="Starting"
                value={anchor}
                onFocus={() => setKind('everyN')}
                onChange={(e) => {
                  setKind('everyN');
                  setAnchor(e.target.value);
                }}
                className="h-10 rounded-lg border border-line bg-white px-2 text-[15px] outline-none focus:border-indigo/50"
              />
            </>,
          )}
          {radio('afterDone', <>{num('afterDone', after, setAfter, 1, 'Days after the last time')} days after I last did it</>)}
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
        </div>

        <div className="rounded-xl bg-washi px-3 py-2.5">
          <p className="text-[13px] text-ink-faint">Next due</p>
          <p className="text-[15px] leading-snug">{preview.length ? preview.map(previewLabel).join(' · ') : 'Not in the next year'}</p>
          {kind === 'afterDone' && <p className="mt-0.5 text-[12px] text-ink-faint">If you do it each time it’s due.</p>}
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
          {toggle(carryOver, setCarryOver, 'Keep it until done', 'If I miss it, it stays on the next days, marked “since Mon”.')}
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
