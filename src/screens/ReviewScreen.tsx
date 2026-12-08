import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Nav } from '../App';
import { Card, Screen, Skeleton } from '../components/ui';
import { db } from '../lib/db';
import { countdown } from '../lib/format';
import { Guard, type LogEntry } from '../lib/guard';
import { review, weekStart } from '../lib/journal';
import { addDays, dayKey } from '../lib/trip';

const short = (day: string) => new Date(`${day}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const weekday = (day: string) => new Date(`${day}T12:00`).toLocaleDateString('en-GB', { weekday: 'short' });

/** Sundays, or any time. Read-only, short, no scores. */
export function ReviewScreen({ nav }: { nav: Nav }) {
  const thisWeek = weekStart(dayKey());
  const [from, setFrom] = useState(thisWeek);
  const [log, setLog] = useState<LogEntry[] | null>(null);
  const quests = useLiveQuery(() => db.quests.where('status').equals('done').toArray(), []);

  useEffect(() => {
    void Guard.getLog().then((r) => setLog(r.entries));
  }, []);

  const r = log && quests ? review(from, log, quests) : null;
  const row = (label: string, value: string | number) => (
    <div className="flex items-baseline justify-between gap-3 py-2.5">
      <span className="text-[16px] text-ink-soft">{label}</span>
      <span className="font-display text-[22px] tabular-nums">{value}</span>
    </div>
  );

  return (
    <Screen title="The week" onBack={nav.back}>
      <div className="flex items-center gap-2">
        <button aria-label="Week before" onClick={() => setFrom(addDays(from, -7))} className="flex h-11 w-11 items-center justify-center rounded-full text-ink-soft active:bg-line/60">
          <ChevronLeft size={24} />
        </button>
        <p className="flex-1 text-center text-[16px] font-semibold">
          {short(from)} – {short(addDays(from, 6))}
          {from === thisWeek && <span className="font-normal text-ink-faint"> · this week</span>}
        </p>
        <button
          aria-label="Week after"
          disabled={from >= thisWeek}
          onClick={() => setFrom(addDays(from, 7))}
          className="flex h-11 w-11 items-center justify-center rounded-full text-ink-soft active:bg-line/60 disabled:opacity-30"
        >
          <ChevronRight size={24} />
        </button>
      </div>
      {!r && <Skeleton blocks={['h-40', 'h-28']} />}
      {r && (
        <>
          <Card className="divide-y divide-line py-1">
            {row('Days with a sit', r.daysSat)}
            {row('Evening windows', r.windows)}
            {row('Emergency passes', r.passes.length)}
            {row('Quests done', r.questsDone.length)}
            {row('Onsen and sento', r.onsen)}
          </Card>
          {r.passes.length > 0 && (
            <Card>
              <h3 className="text-[17px]">Why the passes</h3>
              <ul className="mt-2 space-y-2">
                {r.passes.map((p, i) => (
                  <li key={i} className="text-[15px] leading-snug">
                    <span className="text-ink-faint">{weekday(p.day)} · {p.app} · waited {countdown(p.waitMs)}</span>
                    <span className="block">“{p.reason}”</span>
                  </li>
                ))}
              </ul>
              {r.passesCancelled > 0 && (
                <p className="mt-3 text-[14px] text-ink-faint">
                  And {r.passesCancelled} you started and let go of.
                </p>
              )}
            </Card>
          )}
          {r.questsDone.length > 0 && (
            <Card>
              <h3 className="text-[17px]">What you did</h3>
              <ul className="mt-2 space-y-1.5">
                {r.questsDone.map((q) => (
                  <li key={q.id}>
                    <button onClick={() => nav.open('quest', { id: q.id })} className="text-left text-[15px] leading-snug">
                      <span className="text-ink-faint">{weekday(dayKey(q.doneAt!))} · </span>
                      {q.title}
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}
