import { addDays, dayKey, daysBetween, isOnsen, type Collection, type Quest, type Trip } from './trip';
import { dayCover, type PhotoRow } from './photoRows';

/** Before round 6: a photo (or a few) with an optional line. Read only by the migration and old backups. */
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

/** Before round 6: a photo taken with a to-do (other than the journal page). */
export interface TodoPhoto {
  path: string;
  at: number;
  /** The to-do's title when the photo was taken. */
  title: string;
}

/** The parts of a day record the album reads. */
export interface DayLike {
  day: string;
  cover?: string;
  title?: string;
  note?: string;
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

// ---- Everything with a photo ----

export type PhotoKind = 'quest' | 'moment' | 'journal';

/** A photo row as the screens show it: with what it's for. */
export interface AlbumPhoto extends PhotoRow {
  kind: PhotoKind;
  /** The quest's title, the to-do's, or the first collection's. */
  title?: string;
}

/** Rows → album photos, oldest first. */
export function albumPhotos(rows: PhotoRow[], names: { quests?: Quest[]; todos?: { id: string; title: string }[]; collections?: Collection[] } = {}): AlbumPhoto[] {
  const quest = new Map((names.quests ?? []).map((q) => [q.id, q.title]));
  const todo = new Map((names.todos ?? []).map((t) => [t.id, t.title]));
  const col = new Map((names.collections ?? []).map((c) => [c.id, c.title]));
  return rows
    .map((r): AlbumPhoto => {
      const kind: PhotoKind = r.todoId ? 'journal' : r.questId ? 'quest' : 'moment';
      const title = r.todoId
        ? (todo.get(r.todoId) ?? (r.todoId === 'journal' ? 'Journal page' : undefined))
        : ((r.questId && quest.get(r.questId)) || r.collectionIds.map((c) => col.get(c)).find(Boolean) || undefined);
      return { ...r, kind, title };
    })
    .sort((a, b) => a.at - b.at);
}

// ---- Days and chapters ----

export interface AlbumDay {
  day: string;
  /** The cover: picked, else the first highlight, else the first photo. */
  cover?: AlbumPhoto;
  /** Every photo of the day, oldest first (the cover among them). */
  photos: AlbumPhoto[];
  /** Quests finished that day, in the order they were done. */
  quests: Quest[];
  title?: string;
  note?: string;
}

export interface Chapter {
  /** "stay-0", "stay-1"… in itinerary order, or "before" / "after" the trip. */
  key: string;
  city: string;
  from: string;
  to: string;
  days: AlbumDay[];
  /** The stay's first highlight, else its first photo (a path). */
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

/** The album's days: every day with a photo or a finished quest, each with its photos oldest first. */
export function albumDays(photos: AlbumPhoto[], quests: Quest[], days: DayLike[]): Map<string, AlbumDay> {
  const rec = new Map(days.map((d) => [d.day, d]));
  const byDay = new Map<string, AlbumDay>();
  const dayOf = (day: string) => {
    let d = byDay.get(day);
    if (!d) {
      const r = rec.get(day);
      d = { day, photos: [], quests: [], title: r?.title, note: r?.note };
      byDay.set(day, d);
    }
    return d;
  };
  for (const p of [...photos].sort((a, b) => a.at - b.at)) dayOf(p.day).photos.push(p);
  for (const q of quests.filter((q) => q.status === 'done' && q.doneAt).sort((a, b) => a.doneAt! - b.doneAt!)) dayOf(dayKey(q.doneAt!)).quests.push(q);
  for (const d of byDay.values()) d.cover = dayCover(d.photos, rec.get(d.day)?.cover);
  return byDay;
}

/**
 * The album: one chapter per stay in the itinerary (Tokyo twice), oldest first, each with its
 * days oldest first. A chapter appears once it has something in it, or while you're in it.
 */
export function chapters(trip: Trip, today: string, photos: AlbumPhoto[], quests: Quest[], days: DayLike[]): Chapter[] {
  const stays = trip.itinerary;
  const byDay = albumDays(photos, quests, days);
  const done = quests.filter((q) => q.status === 'done' && q.doneAt);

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
    const all = ds.flatMap((d) => d.photos);
    const isStay = r.key.startsWith('stay-');
    const end = today < r.to ? today : r.to;
    const dayCount = isStay ? (today >= r.from ? daysBetween(r.from, end) + 1 : 0) : ds.length;
    const inRange = (q: Quest) => {
      const d = dayKey(q.doneAt!);
      return d >= r.from && d <= r.to;
    };
    const questsDone = done.filter(inRange);
    // A bath without a quest: a day with photos in the baths collection.
    const bathDays = new Set(all.filter((p) => p.collectionIds.includes('col-baths') && !p.questId).map((p) => p.day));
    const baths = questsDone.filter(isOnsen).length + bathDays.size;
    const facts = [dayCount > 0 && plural(dayCount, 'day'), questsDone.length > 0 && plural(questsDone.length, 'quest'), baths > 0 && plural(baths, 'bath')]
      .filter(Boolean)
      .join(' · ');
    out.push({
      key: r.key,
      city: r.city,
      from: isStay ? r.from : (ds[0]?.day ?? r.from),
      to: isStay ? r.to : (ds[ds.length - 1]?.day ?? r.to),
      days: ds,
      cover: (all.find((p) => p.highlight) ?? all[0])?.path,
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
