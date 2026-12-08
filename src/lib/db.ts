import Dexie, { type EntityTable } from 'dexie';
import seedJson from '../../seed-quests.json';
import { addDays, dayKey, mergeQuests, normalizeQuest, tripFromSeed, type Category, type Quest, type Seed, type Trip, type With } from './trip';
import type { Shortlists, StayPick } from './shortlist';
import type { Omiyage } from './journal';
import { addPhotos, makeCover, migrateQuest, nextStar, type Moment, type TodoPhoto } from './album';
import { builtInTodos, migrateDay, JOURNAL, type LegacyDay, type Todo } from './todos';
import type { Backup } from './backup';
import { unreferenced } from './photoPaths';
import { deletePhotoFiles } from './files';

/** One guard day's own record: the to-dos ticked and the day's one thing. */
export interface DayRecord {
  day: string;
  /** To-do id → when it was ticked. */
  done?: Record<string, number>;
  /** The journal to-do's photo of the page. */
  journalPhoto?: string;
  journalAt?: number;
  /** Photos taken with other to-dos. */
  todoPhotos?: Record<string, TodoPhoto>;
  /** Photo of the day: one per day. */
  star?: string;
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
  todos: EntityTable<Todo, 'id'>;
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

// Round 4: to-dos with their own rhythm. The habit flags on days move into `done`.
db.version(4)
  .stores({ todos: 'id, order' })
  .upgrade(async (tx) => {
    await tx.table('days').toCollection().modify((d: LegacyDay) => {
      const m = migrateDay(d);
      if (m === d) return;
      d.done = m.done;
      delete d.moved;
      delete d.journal;
      delete d.laptopPacked;
    });
    if ((await tx.table('todos').count()) === 0) await tx.table('todos').bulkAdd(builtInTodos(dayKey()));
    await tx.table('meta').put({ key: 'todosMade', value: true });
  });

// Round 4, part C: your own quests are `mine`, and "Not for me" is `dismissed`.
db.version(5)
  .stores({})
  .upgrade((tx) =>
    tx
      .table('quests')
      .toCollection()
      .modify((q: Quest) => {
        const m = normalizeQuest(q);
        q.source = m.source;
        q.status = m.status;
      }),
  );

/** A fresh install has no upgrade to run: make the built-in to-dos once. */
export async function ensureTodos(): Promise<void> {
  await db.transaction('rw', db.todos, db.meta, async () => {
    if (await getMeta('todosMade', false)) return;
    if ((await db.todos.count()) === 0) await db.todos.bulkAdd(builtInTodos(dayKey()));
    await setMeta('todosMade', true);
  });
}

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
  await ensureTodos();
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

/** Ticks (or unticks) a to-do on a day. */
export async function tickTodo(day: string, id: string, on: boolean) {
  await db.transaction('rw', db.days, async () => {
    const old = (await db.days.get(day)) ?? { day };
    const done = { ...(old.done ?? {}) };
    if (on) done[id] = Date.now();
    else delete done[id];
    await db.days.put({ ...old, done, day });
  });
}

/** A to-do's photo on a day: ticks it too. The journal keeps its own fields (the Album reads them). */
export async function setTodoPhoto(day: string, todo: Todo, path: string) {
  const old = (await db.days.get(day)) ?? { day };
  const at = Date.now();
  const before = todo.id === JOURNAL ? old.journalPhoto : old.todoPhotos?.[todo.id]?.path;
  const done = { ...(old.done ?? {}), [todo.id]: old.done?.[todo.id] ?? at };
  await db.days.put(
    todo.id === JOURNAL
      ? { ...old, journalPhoto: path, journalAt: at, done }
      : { ...old, todoPhotos: { ...(old.todoPhotos ?? {}), [todo.id]: { path, at, title: todo.title } }, done },
  );
  if (before && before !== path) await removedPhotos([before]);
}

// ---- To-dos ----

export async function saveTodo(t: Todo) {
  await db.todos.put(t);
}

/** Deleting archives: past days keep their ticks. Returns the undo. */
export async function archiveTodo(id: string): Promise<() => Promise<void>> {
  await db.todos.update(id, { archived: true });
  return async () => {
    await db.todos.update(id, { archived: false });
  };
}

/** New order, top to bottom. */
export async function reorderTodos(ids: string[]) {
  await db.transaction('rw', db.todos, async () => {
    await Promise.all(ids.map((id, order) => db.todos.update(id, { order })));
  });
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
/** "Not for me": out of every list and suggestion, into the collapsed Dismissed list. Returns Undo. */
export async function dismissQuest(id: string): Promise<() => Promise<void>> {
  const old = await db.quests.get(id);
  await db.quests.update(id, { status: 'dismissed' });
  return async () => {
    if (old) await db.quests.update(id, { status: old.status });
  };
}

/** A stay's shortlist, or that you skipped picking one (the proposal applies). */
export async function setStayPick(key: string, pick: StayPick) {
  const all = await getMeta<Shortlists>('shortlists', {});
  await setMeta('shortlists', { ...all, [key]: pick });
}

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
    source: 'mine',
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
  const [quests, days, omiyage, meta, moments, todos] = await Promise.all([
    db.quests.toArray(),
    db.days.toArray(),
    db.omiyage.toArray(),
    db.meta.toArray(),
    db.moments.toArray(),
    db.todos.toArray(),
  ]);
  return { quests, days, omiyage, meta, moments, todos };
}

/** Replaces quests, days, omiyage and settings with an export's. */
export async function importWeb(web: Backup['web']): Promise<void> {
  await db.transaction('rw', [db.quests, db.days, db.omiyage, db.meta, db.moments, db.todos], async () => {
    await Promise.all([db.quests.clear(), db.days.clear(), db.omiyage.clear(), db.meta.clear(), db.moments.clear(), db.todos.clear()]);
    // An export from before round 2 still has `photo` on quests.
    await db.quests.bulkPut((web.quests as Quest[]).map((q) => normalizeQuest(migrateQuest(q))));
    await db.moments.bulkPut((web.moments ?? []) as Moment[]);
    // An export from before round 4 has habit flags on days and no to-dos.
    await db.days.bulkPut((web.days as DayRecord[]).map(migrateDay));
    await db.omiyage.bulkPut(web.omiyage as Omiyage[]);
    await db.meta.bulkPut(web.meta as Meta[]);
    await db.todos.bulkPut(web.todos?.length ? (web.todos as Todo[]) : builtInTodos(dayKey()));
    await setMeta('todosMade', true);
  });
}

