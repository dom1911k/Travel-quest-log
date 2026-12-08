import { addDays, dayKey, daysBetween, isOnsen, type Collection, type Quest, type Trip } from './trip';

/** A photo (or a few) taken in the moment, with an optional line. */
export interface Moment {
  id: string;
  /** Guard day (04:00 reset), like every other day key. */
  day: string;
  at: number;
  city: string;
  text?: string;
  photos: string[];
  questId?: string;
  collectionId?: string;
}

/** A photo taken with a to-do (other than the journal page, which has its own fields). */
export interface TodoPhoto {
  path: string;
  at: number;
  /** The to-do's title when the photo was taken. */
  title: string;
}

/** The parts of a day record the album reads. */
export interface DayLike {
  day: string;
  journalPhoto?: string;
  journalAt?: number;
  todoPhotos?: Record<string, TodoPhoto>;
  /** Photo of the day: one per day. */
  star?: string;
}

export const MAX_PHOTOS = 6;

// ---- Migration ----

/** Quests used to have one `photo`; now `photos`, the first being the cover. */
export function migrateQuest<T extends { photo?: string; photos?: string[] }>(q: T): T {
  if (!q.photo) return q;
  const { photo, ...rest } = q;
  const had: string[] = (rest as { photos?: string[] }).photos ?? [];
  return { ...rest, photos: had.includes(photo) ? had : [photo, ...had].slice(0, MAX_PHOTOS) } as T;
}

// ---- Photo lists ----

/** `photos` with one moved to the front (the cover). */
export const makeCover = (photos: string[], path: string) => [path, ...photos.filter((p) => p !== path)];
/** Adds photos up to the limit, without duplicates. */
export const addPhotos = (photos: string[], more: string[]) => [...new Set([...photos, ...more])].slice(0, MAX_PHOTOS);

// ---- Photo of the day ----

/** Starring a photo makes it the day's one photo; starring it again takes the star away. */
export function nextStar(current: string | undefined, path: string): string | undefined {
  return current === path ? undefined : path;
}

/** Applies a star to a list of day records: only that day changes, and it keeps exactly one. */
export function applyStar<T extends DayLike>(days: T[], day: string, path: string): T[] {
  const has = days.some((d) => d.day === day);
  const out = days.map((d) => (d.day === day ? { ...d, star: nextStar(d.star, path) } : d));
  return has ? out : [...out, { day, star: path } as T];
}

// ---- Everything with a photo ----

export type PhotoKind = 'quest' | 'moment' | 'journal';

export interface AlbumPhoto {
  path: string;
  day: string;
  at: number;
  city: string;
  kind: PhotoKind;
  /** The quest, or what a moment is linked to (quest or collection). */
  title?: string;
  /** The one line: a quest's note or a moment's text. */
  caption?: string;
  questId?: string;
  momentId?: string;
  collectionId?: string;
}

/** Journal pages saved before journalAt existed count as evening. */
const journalTime = (d: DayLike) => d.journalAt ?? new Date(`${d.day}T21:00`).getTime();

/** Every photo in the app, oldest first. `cityOf` gives the city for a day (for journal pages). */
export function albumPhotos(
  quests: Quest[],
  moments: Moment[],
  days: DayLike[],
  cityOf: (day: string) => string,
  collections: Collection[] = [],
): AlbumPhoto[] {
  const out: AlbumPhoto[] = [];
  const questTitle = new Map(quests.map((q) => [q.id, q.title]));
  const collectionTitle = new Map(collections.map((c) => [c.id, c.title]));
  for (const q of quests) {
    if (q.status !== 'done' || !q.doneAt) continue;
    const day = dayKey(q.doneAt);
    (q.photos ?? []).forEach((path, i) =>
      out.push({ path, day, at: q.doneAt! + i, city: q.city !== 'any' ? q.city : cityOf(day), kind: 'quest', title: q.title, caption: q.note, questId: q.id, collectionId: q.collectionId }),
    );
  }
  for (const m of moments) {
    const title = (m.questId && questTitle.get(m.questId)) || (m.collectionId && collectionTitle.get(m.collectionId)) || undefined;
    m.photos.forEach((path, i) =>
      out.push({ path, day: m.day, at: m.at + i, city: m.city, kind: 'moment', title, caption: m.text, momentId: m.id, questId: m.questId, collectionId: m.collectionId }),
    );
  }
  for (const d of days) {
    if (d.journalPhoto) out.push({ path: d.journalPhoto, day: d.day, at: journalTime(d), city: cityOf(d.day), kind: 'journal', title: 'Journal page' });
    for (const p of Object.values(d.todoPhotos ?? {})) out.push({ path: p.path, day: d.day, at: p.at, city: cityOf(d.day), kind: 'journal', title: p.title });
  }
  return out.sort((a, b) => a.at - b.at);
}

// ---- Days and chapters ----

export type Entry =
  | { kind: 'moment'; at: number; moment: Moment }
  | { kind: 'quest'; at: number; quest: Quest }
  | { kind: 'journal'; at: number; photo: string; title?: string };

export interface AlbumDay {
  day: string;
  /** The starred photo, else undefined. */
  star?: string;
  /** Moments, finished quests and the journal page, in time order. */
  entries: Entry[];
  photos: AlbumPhoto[];
}

export interface Chapter {
  /** "stay-0", "stay-1"… in itinerary order, or "before" / "after" the trip. */
  key: string;
  city: string;
  from: string;
  to: string;
  days: AlbumDay[];
  /** First starred photo of the stay, else its first photo. */
  cover?: string;
  /** "6 days · 9 quests · 3 baths" */
  facts: string;
  /** Today is in this stay. */
  current: boolean;
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Which chapter a day belongs to: the stay you arrive at on a travel day, like the rest of the app. */
export function chapterKey(trip: Trip, day: string): string {
  const stays = trip.itinerary;
  if (!stays.length || day < stays[0].from) return 'before';
  const last = stays.length - 1;
  if (day > stays[last].to) return 'after';
  for (let i = last; i >= 0; i--) if (day >= stays[i].from) return `stay-${i}`;
  return 'before';
}

/**
 * The album: one chapter per stay in the itinerary (Tokyo twice), oldest first, each with its
 * days oldest first. A chapter appears once it has something in it, or while you're in it.
 */
export function chapters(
  trip: Trip,
  today: string,
  quests: Quest[],
  moments: Moment[],
  days: DayLike[],
  collections: Collection[] = [],
): Chapter[] {
  const stays = trip.itinerary;
  const cityOf = (day: string) => {
    const k = chapterKey(trip, day);
    return k.startsWith('stay-') ? stays[Number(k.slice(5))].city : '';
  };
  const photos = albumPhotos(quests, moments, days, cityOf, collections);
  const stars = new Map(days.filter((d) => d.star).map((d) => [d.day, d.star!]));

  const byDay = new Map<string, AlbumDay>();
  const dayOf = (day: string) => byDay.get(day) ?? (byDay.set(day, { day, star: stars.get(day), entries: [], photos: [] }), byDay.get(day)!);
  for (const p of photos) dayOf(p.day).photos.push(p);
  for (const m of moments) dayOf(m.day).entries.push({ kind: 'moment', at: m.at, moment: m });
  const done = quests.filter((q) => q.status === 'done' && q.doneAt);
  for (const q of done) dayOf(dayKey(q.doneAt!)).entries.push({ kind: 'quest', at: q.doneAt!, quest: q });
  for (const d of days) {
    if (d.journalPhoto) dayOf(d.day).entries.push({ kind: 'journal', at: journalTime(d), photo: d.journalPhoto });
    for (const p of Object.values(d.todoPhotos ?? {})) dayOf(d.day).entries.push({ kind: 'journal', at: p.at, photo: p.path, title: p.title });
  }
  for (const d of byDay.values()) {
    d.entries.sort((a, b) => a.at - b.at);
    // A star on a photo that's gone doesn't count.
    if (d.star && !d.photos.some((p) => p.path === d.star)) d.star = undefined;
  }

  const ranges: { key: string; city: string; from: string; to: string }[] = [];
  if (stays.length) {
    ranges.push({ key: 'before', city: '', from: '0000-01-01', to: addDays(stays[0].from, -1) });
    stays.forEach((s, i) => ranges.push({ key: `stay-${i}`, city: s.city, from: s.from, to: i < stays.length - 1 ? addDays(stays[i + 1].from, -1) : s.to }));
    ranges.push({ key: 'after', city: '', from: addDays(stays[stays.length - 1].to, 1), to: '9999-12-31' });
  }

  const out: Chapter[] = [];
  for (const r of ranges) {
    const ds = [...byDay.values()].filter((d) => d.day >= r.from && d.day <= r.to).sort((a, b) => (a.day < b.day ? -1 : 1));
    const current = r.key.startsWith('stay-') && today >= r.from && today <= r.to;
    if (!ds.length && !current) continue;
    const firstStar = ds.find((d) => d.star)?.star;
    const firstPhoto = ds.find((d) => d.photos.length)?.photos[0].path;
    const isStay = r.key.startsWith('stay-');
    const end = today < r.to ? today : r.to;
    const dayCount = isStay ? (today >= r.from ? daysBetween(r.from, end) + 1 : 0) : ds.length;
    const inRange = (q: Quest) => {
      const d = dayKey(q.doneAt!);
      return d >= r.from && d <= r.to;
    };
    const questsDone = done.filter(inRange);
    const baths = questsDone.filter(isOnsen).length + moments.filter((m) => m.collectionId === 'col-baths' && !m.questId && m.day >= r.from && m.day <= r.to).length;
    const facts = [dayCount > 0 && plural(dayCount, 'day'), questsDone.length > 0 && plural(questsDone.length, 'quest'), baths > 0 && plural(baths, 'bath')]
      .filter(Boolean)
      .join(' · ');
    out.push({
      key: r.key,
      city: r.city,
      from: isStay ? r.from : (ds[0]?.day ?? r.from),
      to: isStay ? r.to : (ds[ds.length - 1]?.day ?? r.to),
      days: ds,
      cover: firstStar ?? firstPhoto,
      facts,
      current,
    });
  }
  return out;
}

/** The wall: every photo, newest first, split where the chapter changes. */
export function wall(trip: Trip, photos: AlbumPhoto[]): { key: string; city: string; photos: AlbumPhoto[] }[] {
  const out: { key: string; city: string; photos: AlbumPhoto[] }[] = [];
  for (const p of [...photos].sort((a, b) => b.at - a.at)) {
    const key = chapterKey(trip, p.day);
    const last = out[out.length - 1];
    if (last?.key === key) last.photos.push(p);
    else out.push({ key, city: key.startsWith('stay-') ? trip.itinerary[Number(key.slice(5))].city : '', photos: [p] });
  }
  return out;
}

/** The wall renders in pages: the first `n` photos, keeping their groups. */
export function firstPhotos<G extends { photos: unknown[] }>(groups: G[], n: number): G[] {
  const out: G[] = [];
  let left = n;
  for (const g of groups) {
    if (left <= 0) break;
    out.push(g.photos.length <= left ? g : { ...g, photos: g.photos.slice(0, left) });
    left -= g.photos.length;
  }
  return out;
}

// ---- Quiet days ----

/** A stretch of past days with nothing saved: either all work days or all other days. */
export interface QuietRun {
  from: string;
  to: string;
  work: boolean;
}

/**
 * The past days in [from, to] (before today) with nothing saved, oldest first, split where work
 * days start or end. The story shows each run as one line instead of a gap.
 */
export function quietRuns(from: string, to: string, today: string, filled: Set<string>, workdays: string[] = []): QuietRun[] {
  const work = new Set(workdays);
  const out: QuietRun[] = [];
  for (let d = from; d <= to && d < today; d = addDays(d, 1)) {
    if (filled.has(d)) continue;
    const w = work.has(d);
    const last = out[out.length - 1];
    if (last && last.work === w && addDays(last.to, 1) === d) last.to = d;
    else out.push({ from: d, to: d, work: w });
  }
  return out;
}

/** A stay that has begun and has nothing in it yet (and isn't today's): one line in the story. */
export interface QuietStay {
  key: string;
  city: string;
  from: string;
  to: string;
  /** Every one of its days so far was a work day. */
  work: boolean;
}

export function quietStays(trip: Trip, today: string, shown: { key: string }[]): QuietStay[] {
  const keys = new Set(shown.map((c) => c.key));
  const stays = trip.itinerary;
  const work = new Set(trip.workdays);
  const out: QuietStay[] = [];
  stays.forEach((s, i) => {
    const key = `stay-${i}`;
    if (keys.has(key) || s.from >= today) return;
    const end = i < stays.length - 1 ? addDays(stays[i + 1].from, -1) : s.to;
    const to = end < today ? end : addDays(today, -1);
    let all = true;
    for (let d = s.from; d <= to; d = addDays(d, 1)) all &&= work.has(d);
    out.push({ key, city: s.city, from: s.from, to, work: all });
  });
  return out;
}

/** Where a chapter sits in the story: before the trip, the stays in order, after. */
export const chapterOrder = (key: string) => (key === 'before' ? -1 : key === 'after' ? 1e6 : Number(key.slice(5)));
