import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getMeta } from './db';
import { albumPhotos, chapterKey, chapters, type AlbumPhoto, type Chapter, type Moment } from './album';
import type { Collection, Quest, Trip } from './trip';
import { useDayKey, useTrip } from './useToday';

export interface Album {
  trip: Trip;
  /** The guard day, YYYY-MM-DD. */
  today: string;
  quests: Quest[];
  moments: Moment[];
  collections: Collection[];
  photos: AlbumPhoto[];
  chapters: Chapter[];
  /** Day → its starred photo. */
  stars: Map<string, string>;
  cityOf: (day: string) => string;
  dayPhotos: (day: string) => AlbumPhoto[];
}

/** Everything with a photo, live. Undefined while loading. */
export function useAlbum(): Album | undefined {
  const { trip } = useTrip();
  const today = useDayKey();
  const quests = useLiveQuery(() => db.quests.toArray(), []);
  const moments = useLiveQuery(() => db.moments.toArray(), []);
  const days = useLiveQuery(() => db.days.toArray(), []);
  const collections = useLiveQuery(() => getMeta<Collection[]>('collections', []), []);
  return useMemo(() => {
    if (!trip || !quests || !moments || !days || !collections) return undefined;
    const cityOf = (day: string) => {
      const k = chapterKey(trip, day);
      return k.startsWith('stay-') ? trip.itinerary[Number(k.slice(5))].city : '';
    };
    const photos = albumPhotos(quests, moments, days, cityOf, collections);
    const stars = new Map(days.filter((d) => d.star).map((d) => [d.day, d.star!]));
    return {
      trip,
      today,
      quests,
      moments,
      collections,
      photos,
      chapters: chapters(trip, today, quests, moments, days, collections),
      stars,
      cityOf,
      dayPhotos: (day: string) => photos.filter((p) => p.day === day),
    };
  }, [trip, today, quests, moments, days, collections]);
}
