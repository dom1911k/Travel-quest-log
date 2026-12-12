import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, Check, ChevronDown, ChevronRight } from 'lucide-react';
import type { Nav } from '../App';
import { Card } from './ui';
import { Sheet } from './Sheet';
import { PhotoPicker, PhotoThumb } from './Photo';
import { openViewer } from './PhotoViewer';
import { lightTap } from '../lib/haptics';
import { db, setTodoPhoto, tickTodo, type DayRecord } from '../lib/db';
import { albumPhotos } from '../lib/album';
import type { GuardState } from '../lib/guard';
import { countdown } from '../lib/format';
import type { DayInfo } from '../lib/trip';
import { toast } from './Toast';
import { JOURNAL, nextLabel, nextShort, shortDate, sinceLabel } from '../lib/todos';
import type { TodoRow } from '../lib/useTodos';

function Mark({ on }: { on: boolean }) {
  return (
    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 ${on ? 'border-matcha bg-matcha text-paper' : 'border-line'}`}>
      {on && <Check size={17} strokeWidth={3} />}
    </span>
  );
}

/** Ticking (not unticking) gets one light tap. */
function tick(day: string, id: string, on: boolean) {
  if (on) lightTap();
  void tickTodo(day, id, on);
}

/** One to-do on the strip: a tick, a quiet "since Mon" if carried over, and a photo if it takes one. */
export function TodoRowView({ row, info }: { row: TodoRow; info: DayInfo; rec?: DayRecord }) {
  const [photoOpen, setPhotoOpen] = useState(false);
  const { todo, state } = row;
  // The photo this to-do took today: a photo row tagged with it.
  const row0 = useLiveQuery(
    () => (todo.photo ? db.photos.where('todoId').equals(todo.id).filter((p) => p.day === info.day).first() : undefined),
    [todo.id, todo.photo, info.day],
  );
  const photo = row0?.path;
  return (
    <div className="flex min-h-14 w-full items-center gap-3 text-left">
      <button className="flex min-w-0 flex-1 items-center gap-3 self-stretch py-2 text-left" onClick={() => tick(info.day, todo.id, !state.done)}>
        <Mark on={state.done} />
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] leading-snug">{todo.title}</span>
          {state.since && <span className="block text-[13px] text-ink-faint">{sinceLabel(state.since, info.day)}</span>}
          {!state.due && state.done && <span className="block text-[13px] text-ink-faint">Ticked early</span>}
        </span>
      </button>
      {todo.photo && (
        <button onClick={() => setPhotoOpen(true)} aria-label={`Photo for ${todo.title}`} className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg text-ink-faint active:bg-line/60">
          {photo ? <PhotoThumb path={photo} className="h-10 w-10 rounded-lg" /> : <Camera size={20} />}
        </button>
      )}
      {photoOpen && (
        <Sheet title={todo.title} onClose={() => setPhotoOpen(false)}>
          {photo && (
            <button className="block w-full" onClick={() => row0 && openViewer(albumPhotos([row0], { todos: [todo] }), 0)}>
              <PhotoThumb path={photo} className="h-64 w-full rounded-xl" />
            </button>
          )}
          <PhotoPicker
            label={photo ? 'Replace the photo' : todo.id === JOURNAL ? 'A photo of today’s page' : 'A photo for this'}
            onPicked={(p) => {
              void setTodoPhoto(info.day, todo, p);
              setPhotoOpen(false);
            }}
          />
        </Sheet>
      )}
    </div>
  );
}

/** What isn't due today, folded into one quiet line with each one's next day. Open it to tick one early. */
function NotToday({ rows, day }: { rows: TodoRow[]; day: string }) {
  const [open, setOpen] = useState(false);
  const early = (r: TodoRow) => {
    tick(day, r.todo.id, true);
    toast(r.nextIfTicked ? `Ticked. Next: ${shortDate(r.nextIfTicked, day)}` : 'Ticked');
  };
  return (
    <div className="py-1">
      <button onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center gap-2 text-left text-[14px] text-ink-faint">
        <span className="min-w-0 flex-1">
          Not today:{' '}
          {rows
            .map((r) => {
              const when = nextShort(r.state.next, day);
              return when ? `${r.todo.title} (${when})` : r.todo.title;
            })
            .join(', ')}
        </span>
        <ChevronDown size={17} className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="pb-1">
          {rows.map((r) => (
            <div key={r.todo.id} className="flex min-h-12 items-center gap-3">
              <span className="min-w-0 flex-1 text-[15px] text-ink-soft">
                {r.todo.title}: <span className="text-ink-faint">next {nextLabel(r.state.next, day)}</span>
              </span>
              <button onClick={() => early(r)} className="min-h-11 shrink-0 rounded-full px-3 text-[14px] font-semibold text-indigo active:bg-indigo-soft">
                Tick early
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The sit (the guard's own, always first), then the to-dos due today in your order, carried-over
 * ones included. No streaks, no red: unticked just looks empty.
 */
export function HabitStrip({
  info,
  rec,
  guard,
  now,
  nav,
  rows,
  hide = [],
  noSit = false,
}: {
  info: DayInfo;
  rec?: DayRecord;
  guard: GuardState | null;
  now: number;
  nav: Nav;
  rows: TodoRow[];
  /** Shown elsewhere right now (the journal in "This evening"). */
  hide?: string[];
  /** After the trip: the to-dos without the guard's sit. */
  noSit?: boolean;
}) {
  const sit = guard?.sit;
  const timer = guard?.timer;
  const today = rows.filter((r) => r.state.onStrip && !hide.includes(r.todo.id));
  const later = rows.filter((r) => !r.state.onStrip);
  if (noSit && !rows.length) return null;

  return (
    <Card className="divide-y divide-line py-1">
      {!noSit && (
      <button className="flex min-h-14 w-full items-center gap-3 text-left" onClick={() => !sit?.sat && nav.open('sit')}>
        <Mark on={!!sit?.sat} />
        <span className="min-w-0 flex-1">
          <span className="block text-[16px]">Sit</span>
          <span className="block text-[13px] leading-snug text-ink-faint">
            {sit?.sat
              ? `Done${sit.detail ? ` · ${sit.detail}` : ''}`
              : timer?.running
                ? `Timer: ${countdown(timer.endsAt - now)} left`
                : sit
                  ? `${Math.floor(sit.autoMs / 60_000)} of ${Math.round(sit.thresholdMs / 60_000)} min so far`
                  : ''}
          </span>
        </span>
        {!sit?.sat && (
          <span className="flex shrink-0 items-center text-[14px] font-semibold text-indigo">
            Start a sit <ChevronRight size={18} />
          </span>
        )}
      </button>
      )}

      {today.map((r) => (
        <TodoRowView key={r.todo.id} row={r} info={info} rec={rec} />
      ))}

      {later.length > 0 && <NotToday rows={later} day={info.day} />}
    </Card>
  );
}
