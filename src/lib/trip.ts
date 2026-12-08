/**
 * Trip and quest logic as pure functions (unit-tested): the guard day, the city you're in,
 * workdays and car days, quest filtering for "Give me a day", the seed merge and rhythm facts.
 */

export type Category = 'food' | 'shops' | 'nature' | 'onsen' | 'temples' | 'photo' | 'wildcard' | 'other';
export type Energy = 'low' | 'medium' | 'high';
export type QuestWeather = 'any' | 'dry' | 'rain';
export type QuestStatus = 'open' | 'done' | 'skipped';
/** Who it's for. Missing means either. */
export type With = 'solo' | 'risa' | 'either';
export type Who = 'solo' | 'risa';

export const WITH_LABEL: Record<With, string> = { either: 'Either', solo: 'Just me', risa: 'With Risa' };

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'food', label: 'Food' },
  { id: 'shops', label: 'Shops' },
  { id: 'nature', label: 'Nature/Hike' },
  { id: 'onsen', label: 'Onsen/Sento' },
  { id: 'temples', label: 'Temples & Sits' },
  { id: 'photo', label: 'Photo' },
  { id: 'wildcard', label: 'Wildcard' },
  { id: 'other', label: 'Other' },
];

export interface Quest {
  id: string;
  /** A city id from the itinerary, or 'any'. */
  city: string;
  category: Category;
  title: string;
  titleJa?: string;
  why?: string;
  mapsQuery?: string;
  /** A pasted map link; wins over mapsQuery. */
  mapsUrl?: string;
  energy?: Energy;
  weather?: QuestWeather;
  /** "15m", "45m", "1h", "1-2h", "2-3h", "half-day", "full-day"… */
  duration?: string;
  cost?: string;
  carOnly?: boolean;
  /** "2026-12-30" or "2026-12-30..2026-12-31". */
  dateHint?: string;
  with?: With;
  /** You changed `with` yourself: a later seed doesn't overwrite it. */
  withSetByUser?: boolean;
  status: QuestStatus;
  doneAt?: number;
  note?: string;
  /** Up to 6; the first is the cover. */
  photos?: string[];
  /** Its photos also belong to this collection (chosen when saving). */
  collectionId?: string;
  /** Before round 2 a quest had one photo; migrated to `photos` (see album.ts). */
  photo?: string;
  source: 'seed' | 'user';
  addedAt: number;
}

export interface Stay {
  city: string;
  from: string;
  to: string;
  label: string;
}

export interface DayTrip {
  city: string;
  date: string;
  label: string;
}

export interface Trip {
  itinerary: Stay[];
  dayTrips: DayTrip[];
  workdays: string[];
  /** Inclusive date ranges with a rental car, "from..to". */
  carDays: string[];
}

/** The rental-car days of this trip (Kirishima and Miyazaki), used for carOnly quests. */
export const DEFAULT_CAR_DAYS = ['2026-12-18..2026-12-21', '2026-12-22..2026-12-25'];

// ---- Days ----

const RESET_HOUR = 4;
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The guard day: a new day starts at 04:00 local time, like the native side. */
export function dayKey(now: number = Date.now()): string {
  return ymd(new Date(now - RESET_HOUR * 3600_000));
}

/** "2026-12-31" + 1 → "2027-01-01" (calendar arithmetic, no time zones involved). */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Whole days from a to b ("2026-12-10" → "2026-12-13" is 3). */
export function daysBetween(a: string, b: string): number {
  const toUtc = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

export function inRange(day: string, range: string): boolean {
  const [from, to = from] = range.split('..');
  return day >= from && day <= to;
}

/** Does the range "a..b" share a day with from..to (both inclusive)? */
export function overlaps(range: string, from: string, to: string): boolean {
  const [a, b = a] = range.split('..');
  return a <= to && b >= from;
}

// ---- Where and what kind of day ----

/**
 * The stay for a day. On a travel day (one stay's `to` is the next one's `from`) it's the stay
 * you arrive at. Before the trip: the first stay; after it: the last.
 */
export function stayOn(trip: Trip, day: string): Stay | undefined {
  const stays = trip.itinerary;
  if (!stays.length) return undefined;
  const hit = stays.find((s) => day >= s.from && day < s.to);
  if (hit) return hit;
  if (day < stays[0].from) return stays[0];
  return stays[stays.length - 1];
}

export const dayTripOn = (trip: Trip, day: string) => trip.dayTrips.find((t) => t.date === day);
export const isWorkday = (trip: Trip, day: string) => trip.workdays.includes(day);
export const isCarDay = (trip: Trip, day: string) => trip.carDays.some((r) => inRange(day, r));

/** City ids in itinerary order, each once. */
export function tripCities(trip: Trip): string[] {
  const out: string[] = [];
  for (const c of [...trip.itinerary.map((s) => s.city), ...trip.dayTrips.map((t) => t.city)]) if (!out.includes(c)) out.push(c);
  return out;
}

export function cityName(city: string): string {
  if (city === 'any') return 'Anywhere';
  return city.charAt(0).toUpperCase() + city.slice(1);
}

/**
 * Give me a day for a city you picked yourself (not where today's itinerary has you): its
 * current or next visit, from today on, so that visit's car days and date-bound quests count.
 */
export function visitContext(trip: Trip, today: string, city: string): DayContext {
  const visits = [
    ...trip.itinerary.filter((s) => s.city === city).map((s) => ({ from: s.from, to: addDays(s.to, -1) })),
    ...trip.dayTrips.filter((t) => t.city === city).map((t) => ({ from: t.date, to: t.date })),
  ].sort((x, y) => (x.from < y.from ? -1 : 1));
  const v = visits.find((x) => x.to >= today) ?? visits[visits.length - 1];
  if (!v) return { day: today, cities: [city], carDay: false };
  const from = today > v.from && today <= v.to ? today : v.from;
  let carDay = false;
  for (let d = from; d <= v.to; d = addDays(d, 1)) if (isCarDay(trip, d)) carDay = true;
  return { day: from, until: v.to, cities: [city], carDay };
}

// ---- Give me a day ----

export interface Answers {
  weather: 'dry' | 'rain';
  energy: Energy;
  time: '1h' | 'half' | 'full';
  who: Who;
}

export interface DayContext {
  day: string;
  /** Last day looked at, when planning a whole visit ahead (date-bound quests in it count). */
  until?: string;
  cities: string[]; // where you are, plus a day trip if there is one
  carDay: boolean;
}

/** Upper bound of a duration in minutes ("1-2h" → 120, "half-day" → 240); unknown → 60. */
export function durationMinutes(d?: string): number {
  if (!d) return 60;
  const s = d.toLowerCase().trim();
  if (s.startsWith('half')) return 240;
  if (s.startsWith('full')) return 480;
  const nums = s.match(/\d+(\.\d+)?/g)?.map(Number) ?? [];
  if (!nums.length) return 60;
  const n = Math.max(...nums);
  return s.includes('m') && !s.includes('h') ? n : n * 60;
}

const ENERGY_RANK: Record<Energy, number> = { low: 0, medium: 1, high: 2 };
const TIME_LIMIT: Record<Answers['time'], number> = { '1h': 90, half: 240, full: Infinity };

/** Hard rules: car days, date hints, the answers. Skipped quests never come back here. */
export function fits(q: Quest, ctx: DayContext, a: Answers): boolean {
  if (q.status === 'skipped') return false;
  if (q.carOnly && !ctx.carDay) return false;
  if (q.dateHint && !overlaps(q.dateHint, ctx.day, ctx.until ?? ctx.day)) return false;
  if (a.weather === 'rain' && q.weather === 'dry') return false;
  if (ENERGY_RANK[q.energy ?? 'low'] > ENERGY_RANK[a.energy]) return false;
  if (durationMinutes(q.duration) > TIME_LIMIT[a.time]) return false;
  const w = q.with ?? 'either';
  if (w !== 'either' && w !== a.who) return false;
  return true;
}

/** Lower is better: date-bound first, then not done, then weather that suits the day. */
function rank(q: Quest, a: Answers): number {
  let r = 0;
  if (!q.dateHint) r += 1;
  if (q.status === 'done') r += 10;
  if (a.weather === 'dry' && q.weather === 'rain') r += 2;
  return r;
}

export type Rng = () => number;

function pick(pool: Quest[], n: number, a: Answers, rng: Rng, avoid: Set<string>): Quest[] {
  // Random order within each rank; quests already shown in an earlier shuffle go last.
  const keyed = pool.map((q) => ({ q, k: rank(q, a) + (avoid.has(q.id) ? 5 : 0) + rng() }));
  keyed.sort((x, y) => x.k - y.k);
  return keyed.slice(0, n).map((x) => x.q);
}

/**
 * 2–3 quests from where you are plus 1 wildcard. If the city has fewer than two that fit,
 * more wildcards fill up to three. `avoid` (shown before) goes last; `exclude` never shows,
 * e.g. the thing already picked for today or tomorrow. Photo quests never count: they are
 * short and fit almost any answer, so they come along "on the way" instead (see onTheWay).
 */
export function suggest(
  quests: Quest[],
  ctx: DayContext,
  a: Answers,
  rng: Rng = Math.random,
  avoid = new Set<string>(),
  exclude = new Set<string>(),
): Quest[] {
  const ok = quests.filter((q) => !exclude.has(q.id) && fits(q, ctx, a));
  const local = ok.filter((q) => q.category !== 'wildcard' && q.category !== 'photo' && ctx.cities.includes(q.city));
  const wild = ok.filter((q) => q.category === 'wildcard' && (q.city === 'any' || ctx.cities.includes(q.city)));
  const fromCity = pick(local, 3, a, rng, avoid);
  const wildCount = fromCity.length >= 2 ? 1 : 3 - fromCity.length;
  return [...fromCity, ...pick(wild, wildCount, a, rng, avoid)];
}

// ---- Photo quests along the way ----

/** A stable number for a string (the same day and quest always give the same order). */
function stableHash(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return h >>> 0;
}

/** Open photo quests for these cities on this day, date-bound first, then in the day's own order. */
function openPhotoQuests(quests: Quest[], ctx: DayContext, exclude: Set<string>): Quest[] {
  return quests
    .filter(
      (q) =>
        q.category === 'photo' &&
        q.status === 'open' &&
        !exclude.has(q.id) &&
        ctx.cities.includes(q.city) &&
        (!q.carOnly || ctx.carDay) &&
        (!q.dateHint || overlaps(q.dateHint, ctx.day, ctx.until ?? ctx.day)),
    )
    .map((q) => ({ q, k: (q.dateHint ? 0 : 1) * 2 ** 32 + stableHash(`${ctx.day}/${q.id}`) }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.q);
}

/** "On the way: keep an eye out for…": 1–2 open photo quests that suit the day's answers. */
export function onTheWay(quests: Quest[], ctx: DayContext, a: Answers, exclude = new Set<string>(), n = 2): Quest[] {
  return openPhotoQuests(quests, ctx, exclude)
    // Short by nature: time doesn't matter; weather, energy and who still do.
    .filter((q) => fits(q, ctx, { ...a, time: 'full' }))
    .slice(0, n);
}

/** Today's "keep an eye out for": one open photo quest here, the same all day, another tomorrow. */
export function eyeOutFor(quests: Quest[], ctx: DayContext, exclude = new Set<string>()): Quest | undefined {
  return openPhotoQuests(quests, ctx, exclude)[0];
}

// ---- Seed import ----

export interface Seed {
  version?: number;
  itinerary?: Stay[];
  dayTrips?: DayTrip[];
  workdays?: string[];
  carDays?: string[];
  quests?: Partial<Quest>[];
  collections?: Collection[];
}

/** A trip-long photo series (from the seed). */
export interface Collection {
  id: string;
  title: string;
  titleJa?: string;
  why: string;
  prompt: string;
}

const CATEGORY_IDS = new Set(CATEGORIES.map((c) => c.id));

/** Seed fields only: never status, doneAt, note or photos (nor `with` once you changed it). */
function seedFields(s: Partial<Quest>, old?: Quest): Partial<Quest> {
  const out: Partial<Quest> = {};
  const keys = ['city', 'category', 'title', 'titleJa', 'why', 'mapsQuery', 'mapsUrl', 'energy', 'weather', 'duration', 'cost', 'carOnly', 'dateHint', 'with'] as const;
  for (const k of keys) if (s[k] !== undefined) (out as Record<string, unknown>)[k] = s[k];
  if (out.category && !CATEGORY_IDS.has(out.category)) out.category = 'other';
  if (out.with && !['solo', 'risa', 'either'].includes(out.with)) delete out.with;
  if (old?.withSetByUser) delete out.with;
  return out;
}

/**
 * Merges seed quests into the stored ones by id. New ids are added as open; existing ones get
 * the seed's descriptive fields but keep your status, notes and photos. Nothing is deleted.
 */
export function mergeQuests(existing: Quest[], seed: Partial<Quest>[], now: number = Date.now()): { quests: Quest[]; added: number; updated: number } {
  const byId = new Map(existing.map((q) => [q.id, q]));
  let added = 0;
  let updated = 0;
  for (const s of seed) {
    if (!s.id || !s.title) continue;
    const old = byId.get(s.id);
    if (old) {
      const merged = { ...old, ...seedFields(s, old) };
      if (JSON.stringify(merged) !== JSON.stringify(old)) {
        byId.set(s.id, merged);
        updated++;
      }
    } else {
      byId.set(s.id, {
        city: 'any',
        category: 'other',
        ...seedFields(s),
        id: s.id,
        title: s.title,
        status: 'open',
        source: 'seed',
        addedAt: now,
      } as Quest);
      added++;
    }
  }
  return { quests: [...byId.values()], added, updated };
}

export function tripFromSeed(seed: Seed, current?: Trip): Trip {
  return {
    itinerary: seed.itinerary ?? current?.itinerary ?? [],
    dayTrips: seed.dayTrips ?? current?.dayTrips ?? [],
    workdays: seed.workdays ?? current?.workdays ?? [],
    carDays: seed.carDays ?? current?.carDays ?? DEFAULT_CAR_DAYS,
  };
}

// ---- Rhythm facts ----

const ONSEN = /onsen|sento|温泉|銭湯|bath/i;

export const isOnsen = (q: Quest) => q.category === 'onsen' || ONSEN.test(`${q.title} ${q.titleJa ?? ''}`);
export const isLongHike = (q: Quest) => (q.category === 'nature' || /hike|trail|walk/i.test(q.title)) && durationMinutes(q.duration) >= 180;

/** The guard day of the most recent done quest that matches, if any. */
export function lastDone(quests: Quest[], match: (q: Quest) => boolean): string | undefined {
  let best: number | undefined;
  for (const q of quests) if (q.status === 'done' && q.doneAt && match(q) && (best === undefined || q.doneAt > best)) best = q.doneAt;
  return best === undefined ? undefined : dayKey(best);
}

/** "today", "yesterday", "3 days ago". */
export function ago(day: string, today: string): string {
  const n = daysBetween(day, today);
  if (n <= 0) return 'today';
  if (n === 1) return 'yesterday';
  return `${n} days ago`;
}

// ---- A day at a glance ----

export interface DayInfo {
  day: string;
  city: string;
  label: string;
  overridden: boolean;
  dayTrip?: DayTrip;
  workday: boolean;
  carDay: boolean;
  /** Cities whose quests fit this day: where you are, plus a day trip. */
  cities: string[];
}

/** Where you are and what kind of day it is. A city chosen in Settings wins over the itinerary. */
export function dayInfo(trip: Trip, day: string, override?: string | null): DayInfo {
  const stay = stayOn(trip, day);
  const dt = dayTripOn(trip, day);
  const city = override || stay?.city || 'any';
  return {
    day,
    city,
    label: override ? cityName(override) : (stay?.label ?? cityName(city)),
    overridden: !!override,
    dayTrip: dt,
    workday: isWorkday(trip, day),
    carDay: isCarDay(trip, day),
    cities: dt && dt.city !== city ? [city, dt.city] : [city],
  };
}
