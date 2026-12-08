/**
 * Fewer, better choices (pure, unit-tested): a shortlist of at most six per stay, and the
 * order "Give me a day" draws from.
 */
import { addDays, fits, isCarDay, isOnsen, overlaps, stableHash, type Answers, type DayContext, type Quest, type Rng, type Stay, type Trip } from './trip';

export const SHORTLIST_MAX = 6;

/** One stay of the itinerary. Tokyo at the start and Tokyo at the end are two stays. */
export interface StayRef {
  key: string;
  stay: Stay;
  /** First day there. */
  from: string;
  /** Last day there (the day before you move on). */
  last: string;
}

export const stayKey = (s: Stay) => `${s.city}:${s.from}`;

export function stays(trip: Trip): StayRef[] {
  return trip.itinerary.map((stay) => ({ key: stayKey(stay), stay, from: stay.from, last: stay.to > stay.from ? addDays(stay.to, -1) : stay.from }));
}

/** The stay you're in on `day` (on a travel day, the one you arrive at). None before or after the trip. */
export function stayAt(trip: Trip, day: string): StayRef | undefined {
  return stays(trip).find((r) => day >= r.from && day <= r.last);
}

/** The stay for a city as seen from `day`: the current one, else the next, else the last. */
export function stayForCity(trip: Trip, city: string, day: string): StayRef | undefined {
  const all = stays(trip).filter((r) => r.stay.city === city);
  return all.find((r) => day >= r.from && day <= r.last) ?? all.find((r) => r.from > day) ?? all.at(-1);
}

/**
 * The arrival ritual: the stay that starts on `day`, or, from 18:00 (until the 04:00 reset),
 * the one that starts the next day. `hour` is the clock hour.
 */
export function arrivalFor(trip: Trip, day: string, hour: number): StayRef | undefined {
  const all = stays(trip);
  const evening = hour >= 18 || hour < 4;
  const tomorrow = evening ? all.find((r) => r.from === addDays(day, 1)) : undefined;
  return tomorrow ?? all.find((r) => r.from === day);
}

/** What a stay looks like to quests: its days, its city, whether it has a car day. */
export function stayContext(trip: Trip, r: StayRef): DayContext {
  let carDay = false;
  for (let d = r.from; d <= r.last; d = addDays(d, 1)) if (isCarDay(trip, d)) carDay = true;
  return { day: r.from, until: r.last, cities: [r.stay.city], carDay };
}

/** Could be done on this stay at all: open (not done, not dismissed), car and date hints fit. */
export function available(q: Quest, ctx: DayContext): boolean {
  return q.status === 'open' && (!q.carOnly || ctx.carDay) && (!q.dateHint || overlaps(q.dateHint, ctx.day, ctx.until ?? ctx.day));
}

const NATURE = /hike|trail|forest|mountain|volcano|beach|coast|gorge|waterfall|garden|sunset|river|lake|park|by the water|somewhere high/i;
/** Nature or a bath: the category, or a wildcard/other quest that's clearly one. */
export const isNatureOrOnsen = (q: Quest) =>
  q.category === 'nature' || q.category === 'onsen' || (q.category !== 'food' && q.category !== 'photo' && (isOnsen(q) || NATURE.test(q.title)));

/** Date-bound first, then a stable order per stay (the same proposal every time you look). */
const stableOrder = (qs: Quest[], salt: string) =>
  [...qs].sort((a, b) => Number(!a.dateHint) - Number(!b.dateHint) || stableHash(`${salt}/${a.id}`) - stableHash(`${salt}/${b.id}`));

export interface Proposal {
  /** Your own quests for this city: always on the shortlist. */
  mine: Quest[];
  /** The rest of the default proposal: up to 2 regional food, 1 nature or onsen, 1 photo. */
  seeds: Quest[];
}

/** The default shortlist for a stay: yours first, then seeds up to six in all. More than six of yours: no seeds. */
export function proposal(quests: Quest[], trip: Trip, r: StayRef): Proposal {
  const ctx = stayContext(trip, r);
  const city = r.stay.city;
  const ok = quests.filter((q) => available(q, ctx));
  const mine = ok.filter((q) => q.source === 'mine' && q.city === city);
  const room = SHORTLIST_MAX - mine.length;
  if (room <= 0) return { mine, seeds: [] };
  const seedsHere = ok.filter((q) => q.source !== 'mine' && q.city === city);
  const anywhere = ok.filter((q) => q.source !== 'mine' && q.city === 'any');
  const food = stableOrder(seedsHere.filter((q) => q.category === 'food'), r.key);
  const nature = [...stableOrder(seedsHere.filter(isNatureOrOnsen), r.key), ...stableOrder(anywhere.filter(isNatureOrOnsen), r.key)];
  const photo = stableOrder(seedsHere.filter((q) => q.category === 'photo'), r.key);
  // Variety first when there's little room: food, nature, photo, then the second food.
  const seeds = [food[0], nature[0], photo[0], food[1]].filter((q): q is Quest => !!q);
  return { mine, seeds: seeds.slice(0, room) };
}

/** What you picked for a stay, or that you skipped picking (the proposal applies then). */
export interface StayPick {
  ids: string[];
  skipped?: boolean;
  at: number;
}
export type Shortlists = Record<string, StayPick>;

/**
 * The shortlist in effect: your own quests (always, including ones added later), then what
 * you picked, or the proposal when you skipped or haven't picked. Only what's still available.
 */
export function shortlistFor(quests: Quest[], trip: Trip, r: StayRef, pick?: StayPick): Quest[] {
  const { mine, seeds } = proposal(quests, trip, r);
  if (!pick || pick.skipped) return [...mine, ...seeds];
  const ctx = stayContext(trip, r);
  const byId = new Map(quests.map((q) => [q.id, q]));
  const picked = pick.ids.map((id) => byId.get(id)).filter((q): q is Quest => !!q && q.source !== 'mine' && available(q, ctx));
  return [...mine, ...picked.slice(0, Math.max(0, SHORTLIST_MAX - mine.length))];
}

/** Everything else that could go on a stay's shortlist ("Browse all"): this city and anywhere. */
export function browsable(quests: Quest[], trip: Trip, r: StayRef): Quest[] {
  const ctx = stayContext(trip, r);
  return quests
    .filter((q) => q.source !== 'mine' && (q.city === r.stay.city || q.city === 'any') && available(q, ctx))
    .sort((a, b) => Number(a.city === 'any') - Number(b.city === 'any') || a.category.localeCompare(b.category) || a.title.localeCompare(b.title));
}

// ---- Give me a day ----

/** A small seeded generator, so a day's draw is the same each time it's worked out. */
export function seededRng(seed: string): Rng {
  let x = stableHash(seed) || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 2 ** 32;
  };
}

const shuffled = (qs: Quest[], rng: Rng) =>
  qs
    .map((q) => ({ q, k: (q.dateHint ? 0 : 1) + rng() }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.q);

/**
 * The order suggestions come in: the shortlist first, then the rest of the city (and
 * anywhere), all filtered by the answers. Never done, dismissed, out of their dates, or
 * excluded (already picked for today or tomorrow). Photo quests come "on the way" instead.
 */
export function drawOrder(quests: Quest[], ctx: DayContext, a: Answers, shortlist: Quest[], exclude: Set<string>, rng: Rng): Quest[] {
  const ok = quests.filter(
    (q) => !exclude.has(q.id) && q.category !== 'photo' && (ctx.cities.includes(q.city) || q.city === 'any') && fits(q, ctx, a),
  );
  const listed = new Set(shortlist.map((q) => q.id));
  return [...shuffled(ok.filter((q) => listed.has(q.id)), rng), ...shuffled(ok.filter((q) => !listed.has(q.id)), rng)];
}

/**
 * The next `n` in order, never the same category twice in a row (counting `prev`, the one
 * shown before). Only when nothing else is left does a category repeat.
 */
export function drawNext(order: Quest[], skip: Set<string>, prev: Quest | undefined, n = 1): Quest[] {
  const left = order.filter((q) => !skip.has(q.id));
  const out: Quest[] = [];
  let last = prev;
  while (out.length < n && left.length) {
    const i = Math.max(0, left.findIndex((q) => !last || q.category !== last.category));
    last = left.splice(i, 1)[0];
    out.push(last);
  }
  return out;
}

/** "Something else" can be pressed twice a day; after that it's "Pick one of these three". */
export const MAX_REROLLS = 2;

/** One day of Give me a day, kept across answer changes and app restarts. */
export interface DrawState {
  day: string;
  /** "Something else" presses today. */
  rerolls: number;
  /** Shown today for the current answers, in order: the last one is on screen. */
  shown: string[];
  /** Answered "Not today": not shown again today, whatever the answers. */
  notToday: string[];
  /** The final three, once the rerolls are used. */
  three: string[];
  /** The answers `shown` and `three` belong to. */
  key: string;
}

export const freshDraw = (day: string): DrawState => ({ day, rerolls: 0, shown: [], notToday: [], three: [], key: '' });

export type DrawView = { kind: 'one'; quest: Quest } | { kind: 'three'; quests: Quest[] } | { kind: 'none' };

/** What's on screen for these answers. Returns the state to keep (new answers draw again at the same step). */
export function drawView(order: Quest[], s: DrawState, key: string): { view: DrawView; state: DrawState } {
  const byId = new Map(order.map((q) => [q.id, q]));
  const st: DrawState = s.key === key ? s : { ...s, key, shown: [], three: [] };
  const skip = new Set([...st.notToday, ...st.shown]);
  if (st.rerolls >= MAX_REROLLS) {
    if (st.three.length) {
      const three = st.three.map((id) => byId.get(id)).filter((q): q is Quest => !!q);
      return { view: three.length ? { kind: 'three', quests: three } : { kind: 'none' }, state: st };
    }
    const three = drawNext(order, skip, byId.get(st.shown.at(-1) ?? ''), 3);
    return three.length ? { view: { kind: 'three', quests: three }, state: { ...st, three: three.map((q) => q.id) } } : { view: { kind: 'none' }, state: st };
  }
  const current = byId.get(st.shown.at(-1) ?? '');
  if (current) return { view: { kind: 'one', quest: current }, state: st };
  const [q] = drawNext(order, skip, undefined);
  if (!q) return { view: { kind: 'none' }, state: st };
  return { view: { kind: 'one', quest: q }, state: { ...st, shown: [...st.shown, q.id] } };
}

/**
 * "Something else" on the one shown: `today` keeps it away for the day, `never` means it was
 * dismissed (gone from `order` already). The third time there's no new one, just the three.
 */
export function somethingElse(order: Quest[], s: DrawState, reason: 'today' | 'never'): DrawState {
  if (s.rerolls >= MAX_REROLLS) return s;
  const current = s.shown.at(-1);
  const notToday = reason === 'today' && current ? [...s.notToday, current] : s.notToday;
  const rerolls = s.rerolls + 1;
  const prev = order.find((q) => q.id === current);
  const skip = new Set([...notToday, ...s.shown]);
  if (rerolls >= MAX_REROLLS) return { ...s, notToday, rerolls, three: drawNext(order, skip, prev, 3).map((q) => q.id) };
  const [q] = drawNext(order, skip, prev);
  return { ...s, notToday, rerolls, shown: q ? [...s.shown, q.id] : s.shown };
}
