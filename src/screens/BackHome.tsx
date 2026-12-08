import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpenText, Check, Images, Settings, X } from 'lucide-react';
import type { Nav } from '../App';
import { Button, Card, Screen } from '../components/ui';
import { UpdateNotice } from '../components/Updates';
import { HabitStrip } from '../components/HabitStrip';
import { ask } from '../components/Confirm';
import { toast } from '../components/Toast';
import { db, getMeta, saveTodo, setMeta, type DayRecord } from '../lib/db';
import { Guard, type GuardState, type LogEntry } from '../lib/guard';
import { homeFacts, openChecks, type CheckId, type CheckState } from '../lib/home';
import { useAlbum } from '../lib/useAlbum';
import { useDataActions } from '../lib/useTripBook';
import type { TodoRow } from '../lib/useTodos';
import type { DayInfo } from '../lib/trip';

const DATE = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

/** Asked once after the guard is ended (on Today or the block screen): keep the to-do reminders? */
async function askReminders() {
  if (await getMeta('endAsked', false)) return;
  await setMeta('endAsked', true);
  const timed = (await db.todos.toArray()).filter((t) => !t.archived && t.remindAt);
  if (!timed.length) return;
  const off = await ask({
    title: 'Keep the to-do reminders?',
    text: `${timed.map((t) => t.title).join(', ')} still ${timed.length === 1 ? 'has its own reminder' : 'have their own reminders'}. You can set them again on each to-do.`,
    action: 'Turn them off',
    cancel: 'Keep them',
  });
  if (!off) return;
  await Promise.all(timed.map((t) => saveTodo({ ...t, remindAt: undefined })));
  toast('To-do reminders off');
}

/** Today once the guard is ended: a quiet home screen with the trip's facts, the book and the album. */
export function BackHome({ nav, info, rec, rows, guard }: { nav: Nav; info: DayInfo; rec?: DayRecord; rows: TodoRow[]; guard: GuardState }) {
  const album = useAlbum();
  const [log, setLog] = useState<LogEntry[]>();
  const checks = useLiveQuery(() => getMeta<CheckState>('homeChecklist', {}), []);
  const { busy, msg, tripBook, exportZip } = useDataActions(album);

  useEffect(() => {
    void Guard.getLog().then((r) => setLog(r.entries)).catch(() => setLog([]));
    void askReminders();
  }, []);

  const facts = album && log ? homeFacts({ trip: album.trip, quests: album.quests, photos: album.photos.length, log }) : undefined;
  const mark = (id: CheckId, v: 'done' | 'dismissed' | undefined) => void setMeta('homeChecklist', { ...checks, [id]: v });
  const book = async () => {
    if (await tripBook()) mark('book', 'done');
  };
  const zip = async () => {
    if (await exportZip(true)) mark('zip', 'done');
  };
  const items = checks ? openChecks(checks) : [];

  return (
    <Screen
      title="Back home"
      subtitle={DATE.format(new Date())}
      right={
        <button onClick={() => nav.open('settings')} aria-label="Settings" className="mt-1 flex h-12 w-12 items-center justify-center rounded-full text-ink-soft active:bg-line/60">
          <Settings size={23} />
        </button>
      }
    >
      <UpdateNotice />
      <Card>
        {facts ? (
          <ul className="space-y-1.5">
            {facts.map((f) => (
              <li key={f} className="font-display text-[19px] leading-snug">
                {f}
              </li>
            ))}
          </ul>
        ) : (
          <div className="skeleton h-36 rounded-xl" />
        )}
      </Card>

      <button
        onClick={() => void book()}
        disabled={!album || !!busy}
        className="block w-full rounded-2xl bg-indigo p-5 text-left text-paper active:bg-indigo/90 disabled:opacity-60"
      >
        <span className="flex items-center gap-3">
          <BookOpenText size={28} />
          <span className="font-display text-[24px]">Trip book</span>
        </span>
        <span className="mt-1 block text-[15px] text-paper/80">Every stay with its days, photos and notes. Save it as a PDF.</span>
      </button>
      <Button kind="outline" className="w-full" onClick={() => nav.tab('album')}>
        <Images size={18} /> Album
      </Button>

      {(busy || msg) && (
        <Card className="bg-indigo-soft/60">
          <p className="text-[15px]">{busy ?? msg}</p>
        </Card>
      )}

      {items.length > 0 && (
        <Card className="py-2">
          <p className="pb-1 pt-1 text-[12px] font-bold tracking-wider text-ink-faint">BEFORE YOU FORGET</p>
          <ul className="divide-y divide-line">
            {items.map((c) => {
              const done = checks?.[c.id] === 'done';
              return (
                <li key={c.id} className="flex items-start gap-3 py-2">
                  <button
                    role="checkbox"
                    aria-checked={done}
                    aria-label={c.title}
                    onClick={() => mark(c.id, done ? undefined : 'done')}
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 ${done ? 'border-matcha bg-matcha text-paper' : 'border-line'}`}
                  >
                    {done && <Check size={17} strokeWidth={3} />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className={`text-[16px] ${done ? 'text-ink-faint line-through' : ''}`}>{c.title}</p>
                    {c.text && !done && <p className="text-[14px] leading-snug text-ink-soft">{c.text}</p>}
                    {!done && c.id === 'book' && (
                      <button onClick={() => void book()} disabled={!album || !!busy} className="mt-1 min-h-10 text-[15px] font-semibold text-indigo disabled:opacity-40">
                        Make it now
                      </button>
                    )}
                    {!done && c.id === 'zip' && (
                      <button onClick={() => void zip()} disabled={!!busy} className="mt-1 min-h-10 text-[15px] font-semibold text-indigo disabled:opacity-40">
                        Export now
                      </button>
                    )}
                  </div>
                  {!done && (
                    <button
                      aria-label={`Dismiss: ${c.title}`}
                      onClick={() => mark(c.id, 'dismissed')}
                      className="-mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-faint active:bg-line/60"
                    >
                      <X size={18} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <HabitStrip info={info} rec={rec} guard={guard} now={Date.now()} nav={nav} rows={rows} noSit />
    </Screen>
  );
}
