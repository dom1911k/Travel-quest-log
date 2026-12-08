import { useEffect, useMemo, useState } from 'react';
import { Camera, MapPin, Shuffle } from 'lucide-react';
import type { Nav } from '../App';
import { Button, Card, Screen } from '../components/ui';
import { Sheet } from '../components/Sheet';
import { CATEGORY_ICON, QuestCard, notForMe, questChips } from '../components/QuestCard';
import { getMeta, pickForToday, pickForTomorrow, setMeta } from '../lib/db';
import { mapsHref } from '../lib/maps';
import {
  MAX_REROLLS,
  drawOrder,
  drawView,
  freshDraw,
  seededRng,
  shortlistFor,
  somethingElse,
  stayAt,
  stayForCity,
  type DrawState,
} from '../lib/shortlist';
import { useShortlists } from '../lib/useShortlist';
import { CATEGORIES, cityName, onTheWay, tripCities, visitContext, type Answers, type DayContext, type Quest } from '../lib/trip';
import { useDayRecord, useQuests, useToday, useTrip } from '../lib/useToday';

/** Today's answers and where the draw is, kept for the day (and across answer changes). */
interface Remembered {
  day: string;
  answers: Partial<Answers>;
  city: string | null;
  draw?: DrawState;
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
  const lists = useShortlists();
  // null: where the itinerary (or Settings) has you that day; otherwise a city you picked.
  const [city, setCity] = useState<string | null>(null);
  const info = t ? (forTomorrow ? t.tomorrow : t.today) : undefined;
  // What's already picked for today and tomorrow isn't suggested again.
  const todayRec = useDayRecord(t?.today.day ?? '');
  const tomorrowRec = useDayRecord(t?.tomorrow.day ?? '');
  const pickedKey = [todayRec?.questId, tomorrowRec?.questId].filter(Boolean).join();
  const [a, setA] = useState<Partial<Answers>>({});
  const [draw, setDraw] = useState<DrawState | null>(null);
  const [asking, setAsking] = useState<Quest | null>(null);
  const [sel, setSel] = useState(0);
  const today = t?.today.day;

  useEffect(() => {
    if (!today || draw) return;
    void (async () => {
      const mine = await getMeta<Remembered | null>(memoryKey(forTomorrow), null);
      if (mine?.day === today) {
        setA(mine.answers);
        setCity(mine.city);
        setDraw(mine.draw?.day === today ? mine.draw : freshDraw(today));
        return;
      }
      if (forTomorrow) {
        // Tomorrow's pick starts from today's weather.
        const t0 = await getMeta<Remembered | null>(memoryKey(false), null);
        if (t0?.day === today && t0.answers.weather) setA({ weather: t0.answers.weather });
      }
      setDraw(freshDraw(today));
    })();
  }, [today, draw, forTomorrow]);

  const complete = a.weather && a.energy && a.time && a.who ? (a as Answers) : null;
  const answersKey = complete ? `${complete.weather}/${complete.energy}/${complete.time}/${complete.who}/${city ?? ''}` : '';

  const ctx = useMemo<DayContext | null>(() => {
    if (!info) return null;
    if (city && trip && !info.cities.includes(city)) return visitContext(trip, info.day, city);
    return { day: info.day, cities: info.cities, carDay: info.carDay };
  }, [info?.day, info?.cities.join(), info?.carDay, city, trip]); // eslint-disable-line react-hooks/exhaustive-deps

  // The stay the shortlist comes from: where you are that day, or the visit to the city you picked.
  const shortlist = useMemo(() => {
    if (!trip || !quests || !ctx || !lists) return [];
    const c = ctx.cities[0];
    const ref = stayAt(trip, ctx.day)?.stay.city === c ? stayAt(trip, ctx.day) : stayForCity(trip, c, ctx.day);
    return ref ? shortlistFor(quests, trip, ref, lists[ref.key]) : [];
  }, [trip, quests, ctx, lists]);

  const order = useMemo(
    () => (complete && quests && ctx && today ? drawOrder(quests, ctx, complete, shortlist, new Set(pickedKey.split(',').filter(Boolean)), seededRng(`${today}/${forTomorrow}/${answersKey}`)) : []),
    [answersKey, quests, ctx, shortlist, pickedKey, today], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const res = useMemo(() => (complete && draw && quests ? drawView(order, draw, answersKey) : null), [order, draw, answersKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the day: answers, the city and where the draw is.
  useEffect(() => {
    if (!today || !draw) return;
    const d = res?.state ?? draw;
    if (d !== draw) setDraw(d);
    void setMeta(memoryKey(forTomorrow), { day: today, answers: a, city, draw: d } satisfies Remembered);
  }, [res?.state, JSON.stringify(a), city]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = async (q: Quest) => {
    await (forTomorrow ? pickForTomorrow(q.id) : pickForToday(q.id));
    nav.back();
  };

  const another = async (reason: 'today' | 'never') => {
    const q = asking;
    setAsking(null);
    if (!q || !res) return;
    if (reason === 'never') await notForMe(q);
    setDraw(somethingElse(reason === 'never' ? order.filter((x) => x.id !== q.id) : order, res.state, reason));
    setSel(0);
  };

  // Photo quests don't take a place among the suggestions: one comes along, a shortlisted one first.
  const way = useMemo(() => {
    if (!complete || !quests || !ctx) return undefined;
    const all = onTheWay(quests, ctx, complete, new Set(pickedKey.split(',').filter(Boolean)), 20);
    return all.find((q) => shortlist.some((s) => s.id === q.id)) ?? all[0];
  }, [answersKey, quests, ctx, shortlist, pickedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const here = info ? info.cities.map(cityName).join(' + ') : '';
  const where = ctx ? ctx.cities.map(cityName).join(' + ') : '';
  const others = trip && info ? tripCities(trip).filter((c) => !info.cities.includes(c)) : [];
  const chip = (on: boolean) =>
    `min-h-11 rounded-full border px-4 text-[15px] font-semibold ${on ? 'border-indigo bg-indigo text-paper' : 'border-line text-ink-soft active:bg-line/40'}`;
  const view = res?.view;
  const left = MAX_REROLLS - (res?.state.rerolls ?? 0);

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

      {complete && view?.kind === 'none' && (
        <Card>
          <p className="text-[15px] text-ink-soft">
            {left > 0
              ? 'Nothing fits those answers. Try more time or energy, or add a place with + on the Quests tab.'
              : 'That’s everything that fits these answers today.'}
          </p>
        </Card>
      )}

      {complete && view?.kind === 'one' && (
        <Card>
          <Suggestion q={view.quest} showCity={!!ctx && ctx.cities.length > 1} />
          <div className="mt-4 flex gap-2">
            <Button className="flex-1" onClick={() => void choose(view.quest)}>
              Do this
            </Button>
            <a href={mapsHref(view.quest)} className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-indigo/40 px-4 text-[15px] font-semibold text-indigo active:bg-indigo-soft">
              <MapPin size={18} /> Maps
            </a>
          </div>
          <Button kind="quiet" className="mt-1 w-full" onClick={() => setAsking(view.quest)}>
            <Shuffle size={18} /> Something else
          </Button>
          <p className="text-center text-[13px] text-ink-faint">
            {left === MAX_REROLLS ? 'Twice a day, then three to pick from' : 'Once more, then three to pick from'}
          </p>
        </Card>
      )}

      {complete && view?.kind === 'three' && (
        <>
          <h2 className="px-1 font-display text-[21px]">Pick one of these three</h2>
          <div className="grid grid-cols-3 gap-2">
            {view.quests.map((q, i) => {
              const Icon = CATEGORY_ICON[q.category];
              const on = i === Math.min(sel, view.quests.length - 1);
              return (
                <button
                  key={q.id}
                  onClick={() => setSel(i)}
                  aria-pressed={on}
                  className={`flex min-h-36 flex-col items-start gap-2 rounded-2xl border bg-paper p-3 text-left ${on ? 'border-indigo ring-2 ring-indigo/30' : 'border-line active:bg-line/40'}`}
                >
                  <Icon size={18} className="text-indigo" />
                  <span className="line-clamp-5 font-display text-[15px] leading-snug wrap-anywhere">{q.title}</span>
                  {q.duration && <span className="mt-auto rounded-full bg-washi px-2 py-0.5 text-[12px] text-ink-soft">{q.duration}</span>}
                </button>
              );
            })}
          </div>
          {(() => {
            const q = view.quests[Math.min(sel, view.quests.length - 1)];
            return (
              <Card>
                <QuestCard q={q} why showCity={!!ctx && ctx.cities.length > 1} />
                <div className="mt-3 flex gap-2">
                  <Button className="flex-1" onClick={() => void choose(q)}>
                    Do this
                  </Button>
                  <a href={mapsHref(q)} className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-indigo/40 px-4 text-[15px] font-semibold text-indigo active:bg-indigo-soft">
                    <MapPin size={18} /> Maps
                  </a>
                </div>
                <Button kind="quiet" className="-ml-4 mt-1" onClick={() => void notForMe(q).then(() => setSel(0))}>
                  Not for me
                </Button>
              </Card>
            );
          })()}
          <p className="px-1 text-center text-[13px] text-ink-faint">No more “Something else” today.</p>
        </>
      )}

      {complete && view && view.kind !== 'none' && way && (
        <div className="px-1">
          <p className="mb-2 text-[14px] text-ink-soft">On the way: keep an eye out for…</p>
          <button
            onClick={() => nav.open('quest', { id: way.id })}
            className="flex min-h-11 max-w-full items-center gap-2 rounded-full border border-line bg-paper px-3.5 py-2 text-left text-[14px] text-ink active:bg-line/40"
          >
            <Camera size={15} className="shrink-0 text-ink-faint" />
            <span className="min-w-0">{way.title}</span>
          </button>
        </div>
      )}

      {asking && (
        <Sheet title="Something else" onClose={() => setAsking(null)}>
          <p className="mb-3 text-[15px] text-ink-soft">“{asking.title}”</p>
          <div className="space-y-2 pb-2">
            <Button className="w-full" onClick={() => void another('today')}>
              Not today
            </Button>
            <Button kind="outline" className="w-full" onClick={() => void another('never')}>
              Not for me
            </Button>
            <p className="pt-1 text-center text-[13px] text-ink-faint">“Not for me” puts it under Dismissed on the Quests tab, where you can bring it back.</p>
          </div>
        </Sheet>
      )}
    </Screen>
  );
}

/** One suggestion, big: what it is, why, and the details. */
function Suggestion({ q, showCity }: { q: Quest; showCity: boolean }) {
  const Icon = CATEGORY_ICON[q.category];
  const label = CATEGORIES.find((c) => c.id === q.category)?.label ?? q.category;
  return (
    <div>
      <p className="flex items-center gap-2 text-[12px] font-bold tracking-wider text-ink-faint">
        <Icon size={15} /> {label.toUpperCase()}
        {q.source === 'mine' && <span className="rounded-full bg-indigo-soft px-2 py-0.5 text-[11px] text-indigo">MINE</span>}
      </p>
      <h2 className="mt-1.5 font-display text-[26px] leading-tight wrap-anywhere">{q.title}</h2>
      {q.titleJa && <p className="text-[14px] text-ink-faint">{q.titleJa}</p>}
      {q.why && <p className="mt-2 text-[16px] leading-relaxed text-ink">{q.why}</p>}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {questChips(q, showCity).map((c) => (
          <span key={c} className="rounded-full bg-washi px-2 py-0.5 text-[12px] text-ink-soft">
            {c}
          </span>
        ))}
      </div>
    </div>
  );
}
