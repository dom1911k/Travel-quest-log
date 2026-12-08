import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Lock } from 'lucide-react';
import type { Nav } from '../App';
import { Button, Screen, Skeleton } from '../components/ui';
import { CATEGORY_ICON } from '../components/QuestCard';
import { setStayPick } from '../lib/db';
import { SHORTLIST_MAX, browsable, proposal, shortlistFor, stays } from '../lib/shortlist';
import { useShortlists } from '../lib/useShortlist';
import { useQuests, useTrip } from '../lib/useToday';
import { cityName, type Quest } from '../lib/trip';

const range = (from: string, last: string) => {
  const f = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00`).toLocaleDateString('en-GB', o);
  return `${f(from, { weekday: 'short', day: 'numeric', month: 'short' })} – ${f(last, { weekday: 'short', day: 'numeric', month: 'short' })}`;
};

/** The arrival ritual: up to six quests for one stay. Yours are always in. */
export function ShortlistScreen({ nav, stayKey }: { nav: Nav; stayKey: string }) {
  const { trip } = useTrip();
  const quests = useQuests();
  const lists = useShortlists();
  const ref = trip ? stays(trip).find((r) => r.key === stayKey) : undefined;
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  const [browse, setBrowse] = useState(false);

  const data = useMemo(() => {
    if (!trip || !quests || !ref || !lists) return null;
    const p = proposal(quests, trip, ref);
    const current = shortlistFor(quests, trip, ref, lists[ref.key]).filter((q) => q.source !== 'mine');
    const top = [...p.seeds, ...current.filter((q) => !p.seeds.some((s) => s.id === q.id))];
    const rest = browsable(quests, trip, ref).filter((q) => !top.some((t) => t.id === q.id));
    return { mine: p.mine, top, rest, current };
  }, [trip, quests, ref?.key, lists]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (data && !chosen) setChosen(new Set(data.current.map((q) => q.id)));
  }, [data, chosen]);

  if (!ref) return <Screen title="New stay" onBack={nav.back}><Skeleton /></Screen>;
  if (!data || !chosen) return <Screen title={`Pick up to ${SHORTLIST_MAX}`} onBack={nav.back}><Skeleton blocks={['h-16', 'h-16', 'h-16', 'h-16']} /></Screen>;

  const room = Math.max(0, SHORTLIST_MAX - data.mine.length);
  const full = chosen.size >= room;
  const toggle = (q: Quest) => {
    const next = new Set(chosen);
    if (next.has(q.id)) next.delete(q.id);
    else if (!full) next.add(q.id);
    setChosen(next);
  };
  const done = async () => {
    await setStayPick(ref.key, { ids: [...chosen], at: Date.now() });
    nav.back();
  };
  const skip = async () => {
    await setStayPick(ref.key, { ids: [], skipped: true, at: Date.now() });
    nav.back();
  };
  const picked = data.mine.length + chosen.size;

  return (
    <Screen title={`Pick up to ${SHORTLIST_MAX} for ${ref.stay.label}`} subtitle={range(ref.from, ref.last)} onBack={nav.back}>
      {data.mine.length > 0 && (
        <section>
          <p className="px-1 pb-1.5 text-[12px] font-bold tracking-wider text-ink-faint">YOURS, ALWAYS IN</p>
          <ul className="space-y-1.5">
            {data.mine.map((q) => (
              <Row key={q.id} q={q} on locked />
            ))}
          </ul>
          {room === 0 && <p className="px-1 pt-2 text-[14px] text-ink-soft">That's more than {SHORTLIST_MAX} of your own already, so no suggestions this time.</p>}
        </section>
      )}

      {room > 0 && (
        <>
          <section>
            <p className="px-1 pb-1.5 text-[12px] font-bold tracking-wider text-ink-faint">PROPOSED</p>
            <ul className="space-y-1.5">
              {data.top.map((q) => (
                <Row key={q.id} q={q} on={chosen.has(q.id)} disabled={full && !chosen.has(q.id)} onToggle={() => toggle(q)} />
              ))}
            </ul>
            {!data.top.length && <p className="px-1 text-[15px] text-ink-soft">Nothing to propose for {cityName(ref.stay.city)}. Browse below, or add your own on the Quests tab.</p>}
          </section>

          {data.rest.length > 0 && (
            <section>
              <button onClick={() => setBrowse(!browse)} aria-expanded={browse} className="flex min-h-12 w-full items-center gap-2 px-1 text-left text-[15px] font-semibold text-indigo">
                <ChevronDown size={18} className={`transition-transform ${browse ? 'rotate-180' : ''}`} />
                Browse all ({data.rest.length})
              </button>
              {browse && (
                <ul className="space-y-1.5">
                  {data.rest.map((q) => (
                    <Row key={q.id} q={q} on={chosen.has(q.id)} disabled={full && !chosen.has(q.id)} onToggle={() => toggle(q)} />
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}

      <div className="h-24" />
      <div className="fixed inset-x-0 mx-auto max-w-xl px-4 pb-3" style={{ bottom: 'calc(4rem + env(safe-area-inset-bottom))' }}>
        <p className="mb-2 text-center text-[14px] text-ink-soft">
          {picked} of {SHORTLIST_MAX}
          {full && room > 0 ? ' · untick one to swap' : ''}
        </p>
        <div className="flex gap-2">
          <Button kind="quiet" onClick={() => void skip()}>
            Skip
          </Button>
          <Button className="flex-1 shadow-sm" onClick={() => void done()}>
            Use these
          </Button>
        </div>
      </div>
    </Screen>
  );
}

function Row({ q, on, locked = false, disabled = false, onToggle }: { q: Quest; on: boolean; locked?: boolean; disabled?: boolean; onToggle?: () => void }) {
  const Icon = CATEGORY_ICON[q.category];
  return (
    <li>
      <button
        role="checkbox"
        aria-checked={on}
        aria-label={q.title}
        disabled={locked || disabled}
        onClick={onToggle}
        className={`flex w-full items-start gap-3 rounded-2xl border bg-paper p-3 text-left ${on ? 'border-indigo/50' : 'border-line'} ${disabled ? 'opacity-45' : 'active:bg-line/40'}`}
      >
        <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${on ? 'border-indigo bg-indigo text-paper' : 'border-line'}`}>
          {locked ? <Lock size={13} /> : on && <Check size={15} strokeWidth={3} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[16px] font-semibold leading-snug">
            <Icon size={15} className="shrink-0 text-ink-faint" />
            <span className="min-w-0 wrap-anywhere">{q.title}</span>
          </span>
          {q.why && <span className="mt-0.5 line-clamp-2 block text-[14px] leading-snug text-ink-soft">{q.why}</span>}
          {q.city === 'any' && <span className="mt-1 inline-block rounded-full bg-washi px-2 py-0.5 text-[12px] text-ink-soft">Anywhere</span>}
        </span>
      </button>
    </li>
  );
}
