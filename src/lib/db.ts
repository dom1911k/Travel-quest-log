import Dexie, { type EntityTable } from 'dexie';
import seedJson from '../../seed-quests.json';
import { addDays, dayKey, mergeQuests, tripFromSeed, type Category, type Quest, type Seed, type Trip } from './trip';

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
};

db.version(1).stores({
  quests: 'id, city, category, status, doneAt',
  days: 'day',
  meta: 'key',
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

export async function quickAdd(o: { title: string; category: Category; city: string; link?: string; duration?: string }): Promise<string> {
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
    status: 'open',
    source: 'user',
    addedAt: Date.now(),
  });
  return id;
}

export const deleteQuest = (id: string) => db.quests.delete(id);
