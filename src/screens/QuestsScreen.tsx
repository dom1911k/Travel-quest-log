import { useMemo, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, Images, Plus, RotateCcw, Search, X } from 'lucide-react';
import type { Nav } from '../App';
import { Screen, Skeleton } from '../components/ui';
import { QuestCard } from '../components/QuestCard';
import { QuickAddSheet } from '../components/QuickAddSheet';
import { reopen } from '../lib/db';
import { SHORTLIST_MAX, shortlistFor, stayAt, stayForCity } from '../lib/shortlist';
import { useShortlists } from '../lib/useShortlist';
import { CATEGORIES, cityName, tripCities, type Category, type Quest } from '../lib/trip';
import { useQuests, useToday, useTrip } from '../lib/useToday';

type Fold = 'more' | 'done' | 'dismissed';
// Remembered while the app runs, so coming back from a quest keeps the view.
const remembered: { city: string | null; cat: Category | 'all'; open: Record<Fold, boolean>; query: string; allCities: boolean } = {
  city: null,
  cat: 'all',
  open: { more: false, done: false, dismissed: false },
  query: '',
  allCities: false,
};

const norm = (s: string) => s.toLowerCase().normalize('NFKC');

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`min-h-10 shrink-0 rounded-full border px-3.5 text-[14px] font-semibold ${on ? 'border-indigo bg-indigo text-paper' : 'border-line bg-paper text-ink-soft'}`}
    >
      {children}
    </button>
  );
}

/** A list section; with `open`/`onToggle` it folds away. */
function Section({ title, open, onToggle, action, children }: { title: string; open?: boolean; onToggle?: () => void; action?: ReactNode; children: ReactNode }) {
  const folds = onToggle !== undefined;
  return (
    <section className="space-y-2.5">
      <div className="flex min-h-10 items-center gap-2 px-1">
        {folds ? (
          <button onClick={onToggle} aria-expanded={open} className="flex min-h-11 flex-1 items-center gap-1.5 text-left text-[13px] font-bold tracking-wider text-ink-faint">
            <ChevronDown size={16} className={`transition-transform ${open ? '' : '-rotate-90'}`} />
            {title.toUpperCase()}
          </button>
        ) : (
          <h2 className="flex-1 text-[13px] font-bold tracking-wider text-ink-faint">{title.toUpperCase()}</h2>
        )}
        {action}
      </div>
      {(!folds || open) && children}
    </section>
  );
}

export function QuestsScreen({ nav }: { nav: Nav }) {
  const t = useToday();
  const { trip } = useTrip();
  const quests = useQuests();
  const lists = useShortlists();
  const [cityPick, setCityPick] = useState<string | null>(remembered.city);
  const [cat, setCat] = useState<Category | 'all'>(remembered.cat);
  const [open, setOpen] = useState(remembered.open);
  const [query, setQuery] = useState(remembered.query);
  const [allCities, setAllCities] = useState(remembered.allCities);
  const [adding, setAdding] = useState(false);

  const here = t?.today.city ?? 'any';
  const today = t?.today.day ?? '';
  const city = cityPick ?? here; // 'all' shows every city
  const cities = trip ? tripCities(trip) : [];
  const searching = query.trim().length > 0;
  const everywhere = city === 'all' || (searching && allCities);
  // Searching every city still shows where you are as "This stay".
  const viewCity = city === 'all' ? (searching ? here : null) : everywhere ? here : city;

  const s = useMemo(() => {
    if (!quests || !trip || !lists) return null;
    const words = norm(query.trim());
    const match = (q: Quest) => !words || norm(`${q.title} ${q.titleJa ?? ''} ${q.why ?? ''}`).includes(words);
    const inCat = (q: Quest) => cat === 'all' || q.category === cat;
    const inCity = (q: Quest) => everywhere || q.city === city || q.city === 'any';
    const pool = quests.filter((q) => inCat(q) && inCity(q) && match(q));
    const now = stayAt(trip, today);
    const ref = viewCity ? (now?.stay.city === viewCity ? now : stayForCity(trip, viewCity, today)) : undefined;
    const short = ref ? shortlistFor(quests, trip, ref, lists[ref.key]) : [];
    const ids = new Set(short.map((q) => q.id));
    const byTitle = (a: Quest, b: Quest) => Number(a.city === 'any') - Number(b.city === 'any') || a.title.localeCompare(b.title);
    const openOnes = pool.filter((q) => q.status === 'open' && !ids.has(q.id));
    return {
      ref,
      when: !ref ? '' : ref === now ? 'This stay' : ref.from > today ? `Next stay (${ref.stay.label})` : `Last stay (${ref.stay.label})`,
      stay: short.filter((q) => inCat(q) && match(q)),
      mine: openOnes.filter((q) => q.source === 'mine').sort(byTitle),
      more: openOnes.filter((q) => q.source !== 'mine').sort(byTitle),
      done: pool.filter((q) => q.status === 'done').sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)),
      dismissed: pool.filter((q) => q.status === 'dismissed').sort(byTitle),
    };
  }, [quests, trip, lists, query, cat, city, everywhere, viewCity, today]);

  const setCity = (c: string | null) => {
    remembered.city = c;
    setCityPick(c);
  };
  const setCategory = (c: Category | 'all') => {
    remembered.cat = c;
    setCat(c);
  };
  const toggle = (f: Fold) => {
    const next = { ...open, [f]: !open[f] };
    remembered.open = next;
    setOpen(next);
  };
  const search = (v: string) => {
    remembered.query = v;
    setQuery(v);
  };

  const card = (q: Quest, showCity = everywhere) => <QuestCard key={q.id} q={q} showCity={showCity} dismiss onClick={() => nav.open('quest', { id: q.id })} />;
  const openCount = s ? s.stay.length + s.mine.length + s.more.length : 0;
  const nothing = s && !openCount && !s.done.length && !s.dismissed.length;
  const moreTitle = city === 'all' && !searching ? `All quests (${s?.more.length ?? 0})` : everywhere ? `More, all cities (${s?.more.length ?? 0})` : `More in ${cityName(city)} (${s?.more.length ?? 0})`;

  return (
    <Screen title="Quests" subtitle={s ? `${openCount} open${everywhere ? '' : ` in ${cityName(city)}`}` : ''}>
      <div className="relative">
        <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint" />
        <input
          value={query}
          onChange={(e) => search(e.target.value)}
          placeholder={city === 'all' || allCities ? 'Search all cities' : `Search ${cityName(city)}`}
          aria-label="Search quests"
          className="min-h-12 w-full rounded-xl border border-line bg-paper pl-10 pr-11 text-[16px] outline-none placeholder:text-ink-faint focus:border-indigo/50"
        />
        {searching && (
          <button onClick={() => search('')} aria-label="Clear search" className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-ink-faint active:bg-line/60">
            <X size={18} />
          </button>
        )}
      </div>
      {searching && city !== 'all' && (
        <label className="-mt-1 flex min-h-10 items-center gap-2 px-1 text-[15px] text-ink-soft">
          <input
            type="checkbox"
            checked={allCities}
            onChange={(e) => {
              remembered.allCities = e.target.checked;
              setAllCities(e.target.checked);
            }}
            className="h-5 w-5 accent-indigo"
          />
          Search all cities
        </label>
      )}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <Chip on={city === here && cityPick === null} onClick={() => setCity(null)}>
          {cityName(here)} (here)
        </Chip>
        {cities
          .filter((c) => c !== here)
          .map((c) => (
            <Chip key={c} on={cityPick === c} onClick={() => setCity(c)}>
              {cityName(c)}
            </Chip>
          ))}
        <Chip on={cityPick === 'all'} onClick={() => setCity('all')}>
          All
        </Chip>
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <Chip on={cat === 'all'} onClick={() => setCategory('all')}>
          Everything
        </Chip>
        {CATEGORIES.map((c) => (
          <Chip key={c.id} on={cat === c.id} onClick={() => setCategory(c.id)}>
            {c.label}
          </Chip>
        ))}
      </div>

      {!s && <Skeleton blocks={['h-20', 'h-20', 'h-20', 'h-20']} />}
      {nothing && (
        <div className="px-3 py-8 text-center">
          <p className="font-display text-[19px] text-ink">
            {searching ? `Nothing called “${query.trim()}” here.` : city === 'all' || city === 'any' ? 'A blank page for this one.' : `Nothing like this in ${cityName(city)} yet.`}
          </p>
          <p className="mt-1 text-[15px] text-ink-soft">
            {searching && !everywhere ? 'Try “Search all cities”, or add it with +.' : 'Spotted something good? Add it with + and it’ll be here next time.'}
          </p>
        </div>
      )}
      {cat === 'photo' && (
        <button
          onClick={() => nav.open('collections')}
          className="flex min-h-12 w-full items-center gap-3 rounded-2xl px-3 text-left text-[15px] text-ink-soft active:bg-line/40"
        >
          <Images size={19} className="text-indigo" />
          <span className="flex-1">Collections</span>
          <ChevronRight size={18} className="text-ink-faint" />
        </button>
      )}

      {s && !nothing && (
        <>
          {s.ref && (s.stay.length > 0 || !searching) && (
            <Section
              title={s.when}
              action={
                <button onClick={() => nav.open('shortlist', { stay: s.ref!.key })} className="min-h-10 px-1 text-[14px] font-semibold text-indigo">
                  {lists?.[s.ref.key] && !lists[s.ref.key].skipped ? 'Change' : `Pick up to ${SHORTLIST_MAX}`}
                </button>
              }
            >
              {s.stay.length ? (
                <div className="space-y-2.5">{s.stay.map((q) => card(q, q.city !== s.ref!.stay.city && q.city !== 'any'))}</div>
              ) : (
                <p className="px-1 text-[15px] text-ink-soft">Nothing on the shortlist{cat !== 'all' ? ' in this category' : ''}.</p>
              )}
            </Section>
          )}
          {s.mine.length > 0 && (
            <Section title="Mine">
              <div className="space-y-2.5">{s.mine.map((q) => card(q))}</div>
            </Section>
          )}
          {s.more.length > 0 && (
            <Section title={moreTitle} open={open.more || searching || (city === 'all' && !searching)} onToggle={() => toggle('more')}>
              <div className="space-y-2.5">{s.more.map((q) => card(q))}</div>
            </Section>
          )}
          {s.done.length > 0 && (
            <Section title={`Done (${s.done.length})`} open={open.done} onToggle={() => toggle('done')}>
              <div className="space-y-2.5">{s.done.map((q) => card(q))}</div>
            </Section>
          )}
          {s.dismissed.length > 0 && (
            <Section title={`Dismissed (${s.dismissed.length})`} open={open.dismissed} onToggle={() => toggle('dismissed')}>
              <div className="space-y-2.5">
                {s.dismissed.map((q) => (
                  <div key={q.id} className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">{card(q)}</div>
                    <button
                      onClick={() => void reopen(q.id)}
                      aria-label={`Bring back: ${q.title}`}
                      className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-[14px] font-semibold text-indigo active:bg-indigo-soft"
                    >
                      <RotateCcw size={16} /> Back
                    </button>
                  </div>
                ))}
              </div>
            </Section>
          )}
        </>
      )}

      <button
        onClick={() => setAdding(true)}
        aria-label="Add a quest"
        className="fixed right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-indigo text-paper shadow-lg active:bg-indigo/85"
        style={{ bottom: 'calc(5rem + env(safe-area-inset-bottom))' }}
      >
        <Plus size={26} />
      </button>
      {adding && <QuickAddSheet city={city === 'all' ? here : city} cities={cities} onClose={() => setAdding(false)} />}
    </Screen>
  );
}
