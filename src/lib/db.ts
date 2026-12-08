import Dexie, { type EntityTable } from 'dexie';
import seedJson from '../../seed-quests.json';
import { addDays, dayKey, mergeQuests, tripFromSeed, type Category, type Quest, type Seed, type Trip, type With } from './trip';
import type { Omiyage } from './journal';
import { addPhotos, makeCover, migrateQuest, nextStar, type Moment } from './album';
import type { Backup } from './backup';
import { unreferenced } from './photoPaths';
import { deletePhotoFiles } from './files';

/** One guard day's own record: the habit strip and the day's one thing. */
export interface DayRecord {
  day: string;
  moved?: boolean;
  journal?: boolean;
  journalPhoto?: string;
  journalAt?: number;
  /** Photo of the day: one per day. */
  star?: string;
  laptopPacked?: boolean;
  /** The day's one thing: picked in the morning ("Give me a day") or the evening before. */
  questId?: string;
  pickedAt?: number;
}

interface Meta {
  key: string;
  value: unknown;
}

/** Quests, days and small settings. Guard state is native (see guard.ts), not here. */
export const db = new Dexie('japanquest') as Dexie & {
  quests: EntityTable<Quest, 'id'>;
  days: EntityTable<DayRecord, 'day'>;
  meta: EntityTable<Meta, 'key'>;
  omiyage: EntityTable<Omiyage, 'id'>;
  moments: EntityTable<Moment, 'id'>;
};

db.version(1).stores({
  quests: 'id, city, category, status, doneAt',
  days: 'day',
  meta: 'key',
});
db.version(2).stores({
  omiyage: 'id, bought',
});
// Round 2: moments, and quests get `photos` (several) instead of `photo`.
db.version(3)
  .stores({ moments: 'id, day, at, collectionId, questId' })
  .upgrade((tx) =>
    tx
      .table('quests')
      .toCollection()
      .modify((q: Quest) => {
        const m = migrateQuest(q);
        if (m !== q) {
          q.photos = m.photos;
          delete q.photo;
        }
      }),
  );

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const m = await db.meta.get(key);
  return m ? (m.value as T) : fallback;
}

export const setMeta = (key: string, value: unknown) => db.meta.put({ key, value });

// ---- Seed ----

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Merges a seed (the bundled one, or a picked file). Returns what changed. */
export async function importSeed(seed: Seed): Promise<{ added: number; updated: number }> {
  return db.transaction('rw', db.quests, db.meta, async () => {
    const current = await db.quests.toArray();
    const r = mergeQuests(current, seed.quests ?? []);
    await db.quests.bulkPut(r.quests);
    await setMeta('trip', tripFromSeed(seed, await getMeta<Trip | undefined>('trip', undefined)));
    if (seed.collections) await setMeta('collections', seed.collections);
    return { added: r.added, updated: r.updated };
  });
}

/** First launch, and after an app update with new seed data: merge the bundled seed. */
export async function ensureSeed(): Promise<void> {
  const h = hash(JSON.stringify(seedJson));
  if ((await getMeta('seedHash', '')) === h) return;
  await importSeed(seedJson as Seed);
  await setMeta('seedHash', h);
}

// ---- Days ----

export async function updateDay(day: string, patch: Partial<DayRecord>) {
  const old = (await db.days.get(day)) ?? { day };
  await db.days.put({ ...old, ...patch, day });
}

export const pickForToday = (questId: string) => updateDay(dayKey(), { questId, pickedAt: Date.now() });
export const pickForTomorrow = (questId: string) => updateDay(addDays(dayKey(), 1), { questId, pickedAt: Date.now() });

// ---- Quests ----

/**
 * Done with a line and photos (and, optionally, in a collection). Done again (editing) keeps
 * the original time. Leaving `collectionId` out keeps the one it had.
 */
export async function markDone(id: string, note?: string, photos: string[] = [], collectionId?: string | null) {
  const old = await db.quests.get(id);
  await db.quests.update(id, {
    status: 'done',
    doneAt: old?.status === 'done' && old.doneAt ? old.doneAt : Date.now(),
    note: note?.trim() || undefined,
    photos: photos.length ? photos : undefined,
    ...(collectionId !== undefined ? { collectionId: collectionId || undefined } : {}),
  });
  if (old?.photos) await removedPhotos(old.photos.filter((p) => !photos.includes(p)));
}

/**
 * Marks a quest done and returns the undo: the quest as it was, and the photos that came with
 * it go again (their files after the undo window; gallery copies stay).
 */
export async function markDoneUndoable(id: string, note?: string, photos: string[] = [], collectionId?: string | null): Promise<() => Promise<void>> {
  const old = await db.quests.get(id);
  await markDone(id, note, photos, collectionId);
  return async () => {
    if (!old) return;
    await db.quests.put(old);
    await removedPhotos(photos.filter((p) => !(old.photos ?? []).includes(p)));
  };
}

export async function setQuestPhotos(id: string, photos: string[]) {
  const old = await db.quests.get(id);
  await db.quests.update(id, { photos: photos.length ? photos : undefined });
  if (old?.photos) await removedPhotos(old.photos.filter((p) => !photos.includes(p)));
}

export const addQuestPhotos = async (id: string, more: string[]) => {
  const q = await db.quests.get(id);
  if (q) await db.quests.update(id, { photos: addPhotos(q.photos ?? [], more) });
};

export const coverQuestPhoto = async (id: string, path: string) => {
  const q = await db.quests.get(id);
  if (q?.photos) await db.quests.update(id, { photos: makeCover(q.photos, path) });
};

// ---- Moments ----

export async function saveMoment(m: Omit<Moment, 'id'> & { id?: string }): Promise<string> {
  const id = m.id ?? `mo-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const old = m.id ? await db.moments.get(m.id) : undefined;
  await db.moments.put({ ...m, id, text: m.text?.trim() || undefined });
  if (old) await removedPhotos(old.photos.filter((p) => !m.photos.includes(p)));
  return id;
}

/** Deletes a moment; returns its undo (for the toast). */
export async function deleteMoment(id: string): Promise<() => Promise<void>> {
  const old = await db.moments.get(id);
  await db.moments.delete(id);
  if (old) await removedPhotos(old.photos);
  return async () => {
    if (old) await db.moments.put(old);
  };
}

// ---- Photo files ----

/** How long a removed photo's file is kept, so an undo can still bring it back. */
export const UNDO_MS = 6000;

/**
 * Photos taken out of a quest or moment: no longer the photo of the day, and their files (app
 * copy and thumbnail, never the gallery original) are deleted once nothing shows them.
 */
async function removedPhotos(paths: string[], delay = UNDO_MS) {
  if (!paths.length) return;
  // After the undo window: what nothing shows any more loses its star and its files. (The
  // Album already ignores a star on a photo that's gone, so the short wait doesn't show.)
  const run = async () => {
    const [quests, moments, days] = await Promise.all([db.quests.toArray(), db.moments.toArray(), db.days.toArray()]);
    const gone = unreferenced(paths, { quests, moments, days });
    await unstarGone(gone);
    await deletePhotoFiles(gone);
  };
  if (delay) setTimeout(() => void run().catch(() => undefined), delay);
  else await run();
}

// ---- Photo of the day ----

/** Stars a photo for its day (replacing that day's star), or takes the star away again. */
export async function toggleStar(day: string, path: string) {
  const old = await db.days.get(day);
  await updateDay(day, { star: nextStar(old?.star, path) });
}

/** Removed photos can't stay the photo of the day. */
async function unstarGone(paths: string[]) {
  if (!paths.length) return;
  const gone = new Set(paths);
  const starred = await db.days.filter((d) => !!d.star && gone.has(d.star)).toArray();
  for (const d of starred) await db.days.update(d.day, { star: undefined });
}

export const reopen = (id: string) => db.quests.update(id, { status: 'open', doneAt: undefined });
export const skip = (id: string) => db.quests.update(id, { status: 'skipped' });

/** Your own "who": a later seed update leaves it alone. */
export const setWith = (id: string, w: With) => db.quests.update(id, { with: w, withSetByUser: true });

export async function quickAdd(o: { title: string; category: Category; city: string; link?: string; duration?: string; with?: With }): Promise<string> {
  const id = `my-${Date.now().toString(36)}`;
  const link = o.link?.trim();
  const isUrl = !!link && /^https?:\/\//i.test(link);
  await db.quests.add({
    id,
    title: o.title.trim(),
    category: o.category,
    city: o.city,
    mapsUrl: isUrl ? link : undefined,
    mapsQuery: link && !isUrl ? link : undefined,
    duration: o.duration,
    with: o.with && o.with !== 'either' ? o.with : undefined,
    status: 'open',
    source: 'user',
    addedAt: Date.now(),
  });
  return id;
}

export async function deleteQuest(id: string) {
  const old = await db.quests.get(id);
  await db.quests.delete(id);
  if (old) await removedPhotos([...(old.photos ?? []), ...(old.photo ? [old.photo] : [])]);
}

// ---- Omiyage ----

export async function saveOmiyage(o: Omit<Omiyage, 'id' | 'addedAt'> & { id?: string; addedAt?: number }): Promise<string> {
  const id = o.id ?? `om-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const old = o.id ? await db.omiyage.get(o.id) : undefined;
  const boughtAt = o.bought ? (old?.boughtAt ?? Date.now()) : undefined;
  await db.omiyage.put({ ...o, id, addedAt: o.addedAt ?? old?.addedAt ?? Date.now(), boughtAt });
  return id;
}

export const toggleBought = async (o: Omiyage) => saveOmiyage({ ...o, bought: !o.bought });
export const deleteOmiyage = (id: string) => db.omiyage.delete(id);

// ---- Export / import ----

export async function exportWeb(): Promise<Backup['web']> {
  const [quests, days, omiyage, meta, moments] = await Promise.all([
    db.quests.toArray(),
    db.days.toArray(),
    db.omiyage.toArray(),
    db.meta.toArray(),
    db.moments.toArray(),
  ]);
  return { quests, days, omiyage, meta, moments };
}

/** Replaces quests, days, omiyage and settings with an export's. */
export async function importWeb(web: Backup['web']): Promise<void> {
  await db.transaction('rw', [db.quests, db.days, db.omiyage, db.meta, db.moments], async () => {
    await Promise.all([db.quests.clear(), db.days.clear(), db.omiyage.clear(), db.meta.clear(), db.moments.clear()]);
    // An export from before round 2 still has `photo` on quests.
    await db.quests.bulkPut((web.quests as Quest[]).map(migrateQuest));
    await db.moments.bulkPut((web.moments ?? []) as Moment[]);
    await db.days.bulkPut(web.days as DayRecord[]);
    await db.omiyage.bulkPut(web.omiyage as Omiyage[]);
    await db.meta.bulkPut(web.meta as Meta[]);
  });
}

