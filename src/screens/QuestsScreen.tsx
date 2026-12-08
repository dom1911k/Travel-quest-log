import { useMemo, useState } from 'react';
import { ChevronRight, Images, Plus } from 'lucide-react';
import type { Nav } from '../App';
import { Screen, Skeleton } from '../components/ui';
import { QuestCard } from '../components/QuestCard';
import { QuickAddSheet } from '../components/QuickAddSheet';
import { CATEGORIES, cityName, tripCities, type Category, type Quest } from '../lib/trip';
import { useQuests, useToday, useTrip } from '../lib/useToday';

// Remembered while the app runs, so coming back from a quest keeps the filters.
const remembered: { city: string | null; cat: Category | 'all' } = { city: null, cat: 'all' };

const STATUS_ORDER: Record<Quest['status'], number> = { open: 0, done: 1, skipped: 2 };

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`min-h-10 shrink-0 rounded-full border px-3.5 text-[14px] font-semibold ${on ? 'border-indigo bg-indigo text-paper' : 'border-line bg-paper text-ink-soft'}`}
    >
      {children}
    </button>
  );
}

export function QuestsScreen({ nav }: { nav: Nav }) {
  const t = useToday();
  const { trip } = useTrip();
  const quests = useQuests();
  const [cityPick, setCityPick] = useState<string | null>(remembered.city);
  const [cat, setCat] = useState<Category | 'all'>(remembered.cat);
  const [adding, setAdding] = useState(false);

  const here = t?.today.city ?? 'any';
  const city = cityPick ?? here; // 'all' shows every city
  const cities = trip ? tripCities(trip) : [];

  const shown = useMemo(() => {
    if (!quests) return [];
    return quests
      .filter((q) => (cat === 'all' ? true : q.category === cat))
      .filter((q) => city === 'all' || q.city === city || q.city === 'any')
      .sort(
        (a, b) =>
          STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
          Number(a.city === 'any') - Number(b.city === 'any') ||
          a.title.localeCompare(b.title),
      );
  }, [quests, city, cat]);

  const setCity = (c: string | null) => {
    remembered.city = c;
    setCityPick(c);
  };
  const setCategory = (c: Category | 'all') => {
    remembered.cat = c;
    setCat(c);
  };

  return (
    <Screen title="Quests" subtitle={quests ? `${shown.filter((q) => q.status === 'open').length} open here` : ''}>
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

      {!quests && <Skeleton blocks={['h-20', 'h-20', 'h-20', 'h-20']} />}
      {quests && shown.length === 0 && (
        <div className="px-3 py-8 text-center">
          <p className="font-display text-[19px] text-ink">
            {city === 'all' || city === 'any' ? 'A blank page for this one.' : `Nothing like this in ${cityName(city)} yet.`}
          </p>
          <p className="mt-1 text-[15px] text-ink-soft">Spotted something good? Add it with + and it'll be here next time.</p>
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
      <div className="space-y-2.5">
        {shown.map((q) => (
          <QuestCard key={q.id} q={q} showCity={city === 'all'} onClick={() => nav.open('quest', { id: q.id })} />
        ))}
      </div>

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
