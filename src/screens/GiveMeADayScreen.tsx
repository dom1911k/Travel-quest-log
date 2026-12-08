import { useEffect, useMemo, useState } from 'react';
import { Camera, MapPin, Shuffle } from 'lucide-react';
import type { Nav } from '../App';
import { Button, Card, Screen } from '../components/ui';
import { QuestCard } from '../components/QuestCard';
import { getMeta, pickForToday, pickForTomorrow, setMeta } from '../lib/db';
import { mapsHref } from '../lib/maps';
import { cityName, onTheWay, suggest, tripCities, visitContext, type Answers, type DayContext, type Quest } from '../lib/trip';
import { useDayRecord, useQuests, useToday, useTrip } from '../lib/useToday';

const MAX_SHUFFLES = 2;

/** Today's answers and the last suggestions, kept until an answer changes (or the day does). */
interface Remembered {
  day: string;
  answers: Partial<Answers>;
  city: string | null;
  key: string;
  results: string[];
  seen: string[];
  shuffles: number;
}
const memoryKey = (forTomorrow: boolean) => (forTomorrow ? 'gmad:tomorrow' : 'gmad:today');

const shortDay = (day: string) => new Date(`${day}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const QUESTIONS: { key: keyof Answers; label: string; options: { v: string; label: string }[] }[] = [
  { key: 'weather', label: 'Weather', options: [{ v: 'dry', label: 'Dry' }, { v: 'rain', label: 'Rain' }] },
  { key: 'energy', label: 'Energy', options: [{ v: 'low', label: 'Low' }, { v: 'medium', label: 'Medium' }, { v: 'high', label: 'High' }] },
  { key: 'time', label: 'Time', options: [{ v: '1h', label: '~1 hour' }, { v: 'half', label: 'Half day' }, { v: 'full', label: 'Full day' }] },
  { key: 'who', label: 'Who', options: [{ v: 'solo', label: 'Just me' }, { v: 'risa', label: 'With Risa' }] },
];

export function GiveMeADayScreen({ nav, forTomorrow = false }: { nav: Nav; forTomorrow?: boolean }) {
  const t = useToday();
  const { trip } = useTrip();
  const quests = useQuests();
  // null: where the itinerary (or Settings) has you that day; otherwise a city you picked.
  const [city, setCity] = useState<string | null>(null);
  const info = t ? (forTomorrow ? t.tomorrow : t.today) : undefined;
  // What's already picked for today and tomorrow isn't suggested again ("Something else").
  const todayRec = useDayRecord(t?.today.day ?? '');
  const tomorrowRec = useDayRecord(t?.tomorrow.day ?? '');
  const picked = new Set([todayRec?.questId, tomorrowRec?.questId].filter((x): x is string => !!x));
  const [a, setA] = useState<Partial<Answers>>({});
  const [results, setResults] = useState<Quest[] | null>(null);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const [shuffles, setShuffles] = useState(0);
  // Suggestions restored from earlier today, for these exact answers: shown instead of new ones.
  const [restored, setRestored] = useState<Remembered | null>(null);
  const [loaded, setLoaded] = useState(false);
  const today = t?.today.day;

  useEffect(() => {
    if (!today || loaded) return;
    void (async () => {
      const mine = await getMeta<Remembered | null>(memoryKey(forTomorrow), null);
      if (mine?.day === today) {
        setA(mine.answers);
        setCity(mine.city);
        setRestored(mine);
      } else if (forTomorrow) {
        // Tomorrow's pick starts from today's weather.
        const t0 = await getMeta<Remembered | null>(memoryKey(false), null);
        if (t0?.day === today && t0.answers.weather) setA({ weather: t0.answers.weather });
      }
      setLoaded(true);
    })();
  }, [today, loaded, forTomorrow]);

  const complete = a.weather && a.energy && a.time && a.who ? (a as Answers) : null;
  const answersKey = complete ? `${complete.weather}/${complete.energy}/${complete.time}/${complete.who}/${city ?? ''}` : '';

  const remember = (r: Quest[], seenIds: string[], n: number) => {
    if (!today) return;
    void setMeta(memoryKey(forTomorrow), { day: today, answers: a, city, key: answersKey, results: r.map((q) => q.id), seen: seenIds, shuffles: n } satisfies Remembered);
  };

  // Answers given but not complete yet: still remember them.
  useEffect(() => {
    if (!loaded || !today || complete) return;
    void setMeta(memoryKey(forTomorrow), { day: today, answers: a, city, key: '', results: [], seen: [], shuffles: 0 } satisfies Remembered);
  }, [loaded, JSON.stringify(a), city]); // eslint-disable-line react-hooks/exhaustive-deps
  const ctx = useMemo<DayContext | null>(() => {
    if (!info) return null;
    if (city && trip && !info.cities.includes(city)) return visitContext(trip, info.day, city);
    return { day: info.day, cities: info.cities, carDay: info.carDay };
  }, [info?.day, info?.cities.join(), info?.carDay, city, trip]); // eslint-disable-line react-hooks/exhaustive-deps

  // New answers: a fresh set of suggestions (not on every quest update).
  useEffect(() => {
    if (!loaded || !complete || !quests || !ctx) return;
    if (restored && restored.key === answersKey) {
      const back = restored.results.map((id) => quests.find((q) => q.id === id)).filter((q): q is Quest => !!q && q.status === 'open');
      if (back.length) {
        setResults(back);
        setSeen(new Set(restored.seen));
        setShuffles(restored.shuffles);
        return;
      }
    }
    setRestored(null);
    const r = suggest(quests, ctx, complete, Math.random, new Set(), picked);
    setResults(r);
    setSeen(new Set(r.map((q) => q.id)));
    setShuffles(0);
    remember(r, r.map((q) => q.id), 0);
  }, [answersKey, !!quests, ctx, loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  const shuffle = () => {
    if (!complete || !quests || !ctx || shuffles >= MAX_SHUFFLES) return;
    const r = suggest(quests, ctx, complete, Math.random, seen, picked);
    const nextSeen = [...seen, ...r.map((q) => q.id)];
    setResults(r);
    setSeen(new Set(nextSeen));
    setShuffles(shuffles + 1);
    remember(r, nextSeen, shuffles + 1);
  };

  const choose = async (q: Quest) => {
    await (forTomorrow ? pickForTomorrow(q.id) : pickForToday(q.id));
    nav.back();
  };

  // Photo quests don't take a place among the suggestions; one or two come along instead.
  const way = complete && quests && ctx ? onTheWay(quests, ctx, complete, picked) : [];
  const here = info ? info.cities.map(cityName).join(' + ') : '';
  const where = ctx ? ctx.cities.map(cityName).join(' + ') : '';
  const others = trip && info ? tripCities(trip).filter((c) => !info.cities.includes(c)) : [];
  const chip = (on: boolean) =>
    `min-h-11 rounded-full border px-4 text-[15px] font-semibold ${on ? 'border-indigo bg-indigo text-paper' : 'border-line text-ink-soft active:bg-line/40'}`;

  return (
    <Screen
      title={forTomorrow ? 'Tomorrow’s one thing' : 'Give me a day'}
      subtitle={ctx ? `${where}${ctx.until ? ` · ${shortDay(ctx.day)}–${shortDay(ctx.until)}` : ''}${ctx.carDay ? (ctx.until ? ' · has car days' : ' · car day') : ''}` : ''}
      onBack={nav.back}
    >
      <Card className="space-y-4">
        <div>
          <p className="mb-2 text-[14px] font-semibold text-ink-soft">Where</p>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setCity(null)} className={chip(!city)}>
              {here}
            </button>
            {others.map((c) => (
              <button key={c} onClick={() => setCity(c)} className={chip(city === c)}>
                {cityName(c)}
              </button>
            ))}
          </div>
        </div>
        {QUESTIONS.map((qn) => (
          <div key={qn.key}>
            <p className="mb-2 text-[14px] font-semibold text-ink-soft">{qn.label}</p>
            <div className="flex gap-2">
              {qn.options.map((o) => {
                const on = a[qn.key] === o.v;
                return (
                  <button
                    key={o.v}
                    onClick={() => setA({ ...a, [qn.key]: o.v })}
                    className={`min-h-12 flex-1 rounded-xl border text-[15px] font-semibold ${on ? 'border-indigo bg-indigo text-paper' : 'border-line text-ink-soft active:bg-line/40'}`}
                  >
                    {o.label}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </Card>

      {complete && results && results.length === 0 && (
        <Card>
          <p className="text-[15px] text-ink-soft">Nothing fits those answers. Try more time or energy, or add a place with + on the Quests tab.</p>
        </Card>
      )}

      {complete &&
        results?.map((q) => (
          <Card key={q.id}>
            <QuestCard q={q} why showCity={ctx ? ctx.cities.length > 1 : false} />
            <div className="mt-3 flex gap-2">
              <Button className="flex-1" onClick={() => void choose(q)}>
                This one
              </Button>
              <a href={mapsHref(q)} className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-indigo/40 px-4 text-[15px] font-semibold text-indigo active:bg-indigo-soft">
                <MapPin size={18} /> Maps
              </a>
            </div>
          </Card>
        ))}

      {complete && results && way.length > 0 && (
        <div className="px-1">
          <p className="mb-2 text-[14px] text-ink-soft">On the way: keep an eye out for…</p>
          <div className="flex flex-wrap gap-2">
            {way.map((q) => (
              <button
                key={q.id}
                onClick={() => nav.open('quest', { id: q.id })}
                className="flex min-h-11 max-w-full items-center gap-2 rounded-full border border-line bg-paper px-3.5 py-2 text-left text-[14px] text-ink active:bg-line/40"
              >
                <Camera size={15} className="shrink-0 text-ink-faint" />
                <span className="min-w-0">{q.title}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {complete && results && results.length > 0 && (
        <Button kind="quiet" className="w-full" disabled={shuffles >= MAX_SHUFFLES} onClick={shuffle}>
          <Shuffle size={18} />
          {shuffles >= MAX_SHUFFLES ? 'That’s all the shuffles. Pick one.' : `Shuffle (${MAX_SHUFFLES - shuffles} left)`}
        </Button>
      )}
    </Screen>
  );
}
