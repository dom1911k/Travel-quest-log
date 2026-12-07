import Dexie, { type EntityTable } from 'dexie';
import seedJson from '../../seed-quests.json';
import { addDays, dayKey, mergeQuests, tripFromSeed, type Category, type Quest, type Seed, type Trip, type With } from './trip';
import type { Omiyage } from './journal';
import type { Backup } from './backup';

/** One guard day's own record: the habit strip and the day's one thing. */
export interface DayRecord {
  day: string;
  moved?: boolean;
  journal?: boolean;
  journalPhoto?: string;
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
};

db.version(1).stores({
  quests: 'id, city, category, status, doneAt',
  days: 'day',
  meta: 'key',
});
db.version(2).stores({
  omiyage: 'id, bought',
});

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

export async function markDone(id: string, note?: string, photo?: string) {
  await db.quests.update(id, { status: 'done', doneAt: Date.now(), note: note?.trim() || undefined, photo });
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

export const deleteQuest = (id: string) => db.quests.delete(id);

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
  const [quests, days, omiyage, meta] = await Promise.all([db.quests.toArray(), db.days.toArray(), db.omiyage.toArray(), db.meta.toArray()]);
  return { quests, days, omiyage, meta };
}

/** Replaces quests, days, omiyage and settings with an export's. */
export async function importWeb(web: Backup['web']): Promise<void> {
  await db.transaction('rw', [db.quests, db.days, db.omiyage, db.meta], async () => {
    await Promise.all([db.quests.clear(), db.days.clear(), db.omiyage.clear(), db.meta.clear()]);
    await db.quests.bulkPut(web.quests as Quest[]);
    await db.days.bulkPut(web.days as DayRecord[]);
    await db.omiyage.bulkPut(web.omiyage as Omiyage[]);
    await db.meta.bulkPut(web.meta as Meta[]);
  });
}

