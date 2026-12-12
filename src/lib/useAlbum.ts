import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getMeta } from './db';
import { albumDays, albumPhotos, chapterKey, chapters, type AlbumDay, type AlbumPhoto, type Chapter } from './album';
import type { Collection, Quest, Trip } from './trip';
import { useDayKey, useTrip } from './useToday';

export interface Album {
  trip: Trip;
  /** The guard day, YYYY-MM-DD. */
  today: string;
  quests: Quest[];
  collections: Collection[];
  /** Every photo, oldest first. */
  photos: AlbumPhoto[];
  chapters: Chapter[];
  days: Map<string, AlbumDay>;
  cityOf: (day: string) => string;
  dayPhotos: (day: string) => AlbumPhoto[];
}

/** Every photo, read from `photos`, live. Undefined while loading. */
export function useAlbum(): Album | undefined {
  const { trip } = useTrip();
  const today = useDayKey();
  const rows = useLiveQuery(() => db.photos.orderBy('at').toArray(), []);
  const quests = useLiveQuery(() => db.quests.toArray(), []);
  const days = useLiveQuery(() => db.days.toArray(), []);
  const todos = useLiveQuery(() => db.todos.toArray(), []);
  const collections = useLiveQuery(() => getMeta<Collection[]>('collections', []), []);
  return useMemo(() => {
    if (!trip || !rows || !quests || !days || !todos || !collections) return undefined;
    const cityOf = (day: string) => {
      const k = chapterKey(trip, day);
      return k.startsWith('stay-') ? trip.itinerary[Number(k.slice(5))].city : '';
    };
    const photos = albumPhotos(rows, { quests, todos, collections });
    const byDay = albumDays(photos, quests, days);
    return {
      trip,
      today,
      quests,
      collections,
      photos,
      chapters: chapters(trip, today, photos, quests, days),
      days: byDay,
      cityOf,
      dayPhotos: (day: string) => byDay.get(day)?.photos ?? [],
    };
  }, [trip, today, rows, quests, days, todos, collections]);
}

/** One day's photos only (Today), oldest first, with what they're for. */
export function useDayPhotos(day: string): AlbumPhoto[] | undefined {
  const rows = useLiveQuery(() => (day ? db.photos.where('day').equals(day).toArray() : []), [day]);
  const quests = useLiveQuery(async () => {
    const ids = [...new Set((rows ?? []).map((r) => r.questId).filter((x): x is string => !!x))];
    return ids.length ? (await db.quests.bulkGet(ids)).filter((q): q is Quest => !!q) : [];
  }, [rows]);
  const todos = useLiveQuery(() => db.todos.toArray(), []);
  return useMemo(() => (rows && quests && todos ? albumPhotos(rows, { quests, todos }) : undefined), [rows, quests, todos]);
}
