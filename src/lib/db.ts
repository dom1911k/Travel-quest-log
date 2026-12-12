import Dexie, { type EntityTable } from 'dexie';
import seedJson from '../../seed-quests.json';
import { addDays, dayKey, mergeQuests, normalizeQuest, tripFromSeed, type Category, type Quest, type Seed, type Trip, type With } from './trip';
import type { Shortlists, StayPick } from './shortlist';
import type { Omiyage } from './journal';
import { migrateQuest, type Moment, type TodoPhoto } from './album';
import { builtInTodos, migrateDay, migrateTodo, type LegacyDay, type Todo } from './todos';
import type { Backup } from './backup';
import { isAppPhoto, unreferenced } from './photoPaths';
import { deletePhotoFiles } from './files';
import { cityForDay, planPhotoMigration, rowsFor, type PhotoRow, type PhotoSource } from './photoRows';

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
  /** Before round 6: the photo of the day (a path). Now `cover`; kept, unused, until removed later. */
  star?: string;
  /** Round 6: the day in one line. */
  title?: string;
  /** A few lines about the day. */
  note?: string;
  /** The cover photo's id; without one, the first highlight, else the first photo. */
  cover?: string;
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
  /** Before round 6. Read-only now (the migration reads it); removed in a later release. */
  moments: EntityTable<Moment, 'id'>;
  todos: EntityTable<Todo, 'id'>;
  photos: EntityTable<PhotoRow, 'id'>;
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

// Round 6: one row per photo. Only adds a table: the copy from the old containers runs at app
// start (migratePhotos), after a backup, and nothing old is deleted or renamed.
db.version(6).stores({ photos: 'id, &path, day, at, questId, todoId, *collectionIds' });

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

/** A to-do's photo on a day (replacing the one it had): ticks it too. */
export async function setTodoPhoto(day: string, todo: Todo, path: string) {
  const at = Date.now();
  const before = await db.photos.where('todoId').equals(todo.id).filter((p) => p.day === day).toArray();
  const shot = shotOf(path, at);
  await db.transaction('rw', db.days, db.photos, async () => {
    const old = (await db.days.get(day)) ?? { day };
    await db.days.put({ ...old, done: { ...(old.done ?? {}), [todo.id]: old.done?.[todo.id] ?? at }, day });
    await db.photos.bulkDelete(before.filter((p) => p.path !== path).map((p) => p.id));
    if (!before.some((p) => p.path === path)) await db.photos.add((await newRows([shot], { todoId: todo.id, day }))[0]);
  });
  await removedPaths(before.map((p) => p.path).filter((p) => p !== path));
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
 * the original time. Leaving `collectionId` out keeps the one it had. `photos` are paths: the
 * quest's photos now. New ones become photo rows tagged with the quest; ones left out lose the
 * tag but stay in the Album.
 */
export async function markDone(id: string, note?: string, photos: string[] = [], collectionId?: string | null) {
  const old = await db.quests.get(id);
  await db.quests.update(id, {
    status: 'done',
    doneAt: old?.status === 'done' && old.doneAt ? old.doneAt : Date.now(),
    note: note?.trim() || undefined,
    ...(collectionId !== undefined ? { collectionId: collectionId || undefined } : {}),
  });
  await setQuestPhotos(id, photos, collectionId === undefined ? undefined : { to: collectionId || null, from: old?.collectionId });
}

/**
 * Marks a quest done and returns the undo: the quest as it was, and the photos that came with
 * it go again (their files after the undo window; gallery copies stay).
 */
export async function markDoneUndoable(id: string, note?: string, photos: string[] = [], collectionId?: string | null): Promise<() => Promise<void>> {
  const old = await db.quests.get(id);
  // Every row this can touch, as it was: the quest's photos and any photo it's about to tag.
  const was = [...(await db.photos.where('questId').equals(id).toArray()), ...(await db.photos.where('path').anyOf(photos).toArray())];
  await markDone(id, note, photos, collectionId);
  return async () => {
    if (!old) return;
    await db.quests.put(old);
    const now = await db.photos.where('questId').equals(id).toArray();
    // Only photos that came with this Done go; photos that were already here just get their tags back.
    const added = now.filter((p) => !was.some((w) => w.id === p.id));
    await db.transaction('rw', db.photos, async () => {
      await db.photos.bulkDelete(added.map((p) => p.id));
      await db.photos.bulkPut(was);
    });
    await removedPaths(added.map((p) => p.path));
  };
}

/**
 * A quest's photos become exactly `paths`: new paths become rows tagged with it, rows left out
 * keep their photo but lose the tag. With `collection`, the quest's photos move from its old
 * collection to the new one (or, with null, leave it).
 */
export async function setQuestPhotos(id: string, paths: string[], collection?: { to: string | null; from?: string }) {
  const now = Date.now();
  const shots = paths.map((p) => shotOf(p, now));
  await db.transaction('rw', db.photos, db.meta, async () => {
    const tagged = await db.photos.where('questId').equals(id).toArray();
    const known = await db.photos.where('path').anyOf(paths).toArray();
    for (const r of tagged) if (!paths.includes(r.path)) await db.photos.update(r.id, { questId: undefined });
    for (const r of known) if (r.questId !== id) await db.photos.update(r.id, { questId: id });
    const fresh = shots.filter((s) => !known.some((k) => k.path === s.path));
    if (fresh.length) await db.photos.bulkAdd(await newRows(fresh, { questId: id }));
    if (!collection) return;
    const { to, from } = collection;
    const mine = await db.photos.where('questId').equals(id).toArray();
    for (const r of mine) {
      let cols: string[] = r.collectionIds.filter((c) => c !== from || c === to);
      if (to && !cols.includes(to)) cols = [...cols, to];
      if (cols.join() !== r.collectionIds.join()) await db.photos.update(r.id, { collectionIds: cols });
    }
  });
}

// ---- Photos ----

/** Taken times of photos the app just made, by path (the strips only hand back paths). */
const shots = new Map<string, { takenAt: number; source: PhotoSource; origin?: string }>();

/** photos.ts tells us when a photo was taken as soon as it's in the app. */
export function noteShot(path: string, takenAt: number, source: PhotoSource, origin?: string) {
  shots.set(path, { takenAt, source, origin });
}

function shotOf(path: string, fallback: number) {
  const s = shots.get(path);
  return { path, takenAt: s?.takenAt ?? fallback, source: s?.source ?? 'camera', ...(s?.origin ? { origin: s.origin } : {}) } as const;
}

async function newRows(list: { path: string; takenAt: number; source: PhotoSource; origin?: string }[], tags: Parameters<typeof rowsFor>[1]) {
  const trip = await getMeta<Trip | undefined>('trip', undefined);
  return rowsFor(list, tags, (day) => cityForDay(trip, day), Date.now());
}

/**
 * New photos (just taken or picked), each filed under the guard day of its own time. The first
 * gets the caption. A path already in the app is not added twice. Returns the new rows.
 */
export async function addPhotos(paths: string[], tags: { caption?: string; questId?: string; collectionIds?: string[] } = {}): Promise<PhotoRow[]> {
  const now = Date.now();
  const have = new Set((await db.photos.where('path').anyOf(paths).toArray()).map((p) => p.path));
  const rows = await newRows(
    [...new Set(paths)].filter((p) => !have.has(p)).map((p) => shotOf(p, now)),
    tags,
  );
  await db.photos.bulkAdd(rows);
  return rows;
}

export const updatePhoto = (id: string, patch: Partial<Omit<PhotoRow, 'id' | 'path'>>) => db.photos.update(id, patch);

/** Deletes photos from the app; returns the undo. Files go after the undo window, gallery originals never. */
export async function deletePhotos(ids: string[]): Promise<() => Promise<void>> {
  const rows = (await db.photos.bulkGet(ids)).filter((r): r is PhotoRow => !!r);
  const covered = await db.days.filter((d) => !!d.cover && ids.includes(d.cover)).toArray();
  await db.transaction('rw', db.photos, db.days, async () => {
    await db.photos.bulkDelete(ids);
    for (const d of covered) await db.days.update(d.day, { cover: undefined });
  });
  await removedPaths(rows.map((r) => r.path));
  return async () => {
    await db.transaction('rw', db.photos, db.days, async () => {
      await db.photos.bulkPut(rows);
      for (const d of covered) await db.days.update(d.day, { cover: d.cover });
    });
  };
}

/** The day's cover: this photo (and it's a highlight), or, again, back to the default. */
export async function toggleCover(p: PhotoRow) {
  const d = await db.days.get(p.day);
  if (d?.cover === p.id) {
    await updateDay(p.day, { cover: undefined });
    await updatePhoto(p.id, { highlight: undefined });
  } else {
    await updateDay(p.day, { cover: p.id });
    await updatePhoto(p.id, { highlight: true });
  }
}

// ---- Photo files ----

/** How long a removed photo's file is kept, so an undo can still bring it back. */
export const UNDO_MS = 6000;

/**
 * Photos taken out of the app: their files (app copy and thumbnail, never the gallery original)
 * are deleted after the undo window, if no photo row has them by then.
 */
async function removedPaths(paths: string[], delay = UNDO_MS) {
  const candidates = [...new Set(paths)].filter(isAppPhoto);
  if (!candidates.length) return;
  const run = async () => {
    const still = new Set((await db.photos.where('path').anyOf(candidates).toArray()).map((p) => p.path));
    let gone = candidates.filter((p) => !still.has(p));
    // Until the album update has run, the old containers still own their files.
    if (gone.length && !(await getMeta('photosMigrated', false))) {
      const [quests, moments, days] = await Promise.all([db.quests.toArray(), db.moments.toArray(), db.days.toArray()]);
      gone = unreferenced(gone, { quests, moments, days });
    }
    await deletePhotoFiles(gone);
  };
  if (delay) setTimeout(() => void run().catch(() => undefined), delay);
  else await run();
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

/** Deletes one of your own quests. Its photos stay in the Album, untagged. */
export async function deleteQuest(id: string) {
  await db.transaction('rw', db.quests, db.photos, async () => {
    await db.quests.delete(id);
    await db.photos.where('questId').equals(id).modify((p) => {
      delete p.questId;
    });
  });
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
  const [quests, days, omiyage, meta, moments, todos, photos] = await Promise.all([
    db.quests.toArray(),
    db.days.toArray(),
    db.omiyage.toArray(),
    db.meta.toArray(),
    db.moments.toArray(),
    db.todos.toArray(),
    db.photos.toArray(),
  ]);
  return { quests, days, omiyage, meta, moments, todos, photos };
}

/**
 * Replaces everything with an export's. An export from before round 6 has no `photos`: its
 * moments, quest photos and to-do photos go through the same mapping as the migration.
 */
export async function importWeb(web: Backup['web']): Promise<void> {
  await db.transaction('rw', [db.quests, db.days, db.omiyage, db.meta, db.moments, db.todos, db.photos], async () => {
    await Promise.all([db.quests.clear(), db.days.clear(), db.omiyage.clear(), db.meta.clear(), db.moments.clear(), db.todos.clear(), db.photos.clear()]);
    // An export from before round 2 still has `photo` on quests.
    const quests = (web.quests as Quest[]).map((q) => normalizeQuest(migrateQuest(q)));
    const moments = (web.moments ?? []) as Moment[];
    // An export from before round 4 has habit flags on days and no to-dos.
    const days = (web.days as DayRecord[]).map(migrateDay);
    await db.quests.bulkPut(quests);
    await db.moments.bulkPut(moments);
    await db.days.bulkPut(days);
    await db.omiyage.bulkPut(web.omiyage as Omiyage[]);
    await db.meta.bulkPut(web.meta as Meta[]);
    // An export from before round 7 has the old rhythms: the same mapping as the update.
    await db.todos.bulkPut(web.todos?.length ? (web.todos as Todo[]).map((t) => migrateTodo(t)) : builtInTodos(dayKey()));
    await setMeta('todosMade', true);
    await setMeta('rhythmsMigrated', true);
    if (Array.isArray(web.photos)) {
      // Round 6 or later: the photos are the truth (old containers may still name deleted ones).
      await db.photos.bulkPut(web.photos as PhotoRow[]);
    } else {
      const trip = await getMeta<Trip | undefined>('trip', undefined);
      const plan = planPhotoMigration({ quests, moments, days, existing: [], cityOf: (d) => cityForDay(trip, d), now: Date.now() });
      await db.photos.bulkPut(plan.put);
      for (const c of plan.covers) await db.days.update(c.day, { cover: c.cover });
    }
    await setMeta('photosMigrated', true);
  });
}
