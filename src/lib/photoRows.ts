import { dayKey, dayTripOn, stayOn, type Trip } from './trip';

/**
 * Round 6: a photo is the unit. Every photo is one row, however it was taken; quests, to-dos and
 * collections are tags on it. Pure helpers here (the mapping from the old containers is tested).
 */
export type PhotoSource = 'camera' | 'gallery' | 'recovered' | 'migrated';

export interface PhotoRow {
  id: string;
  /** The app copy ("photos/x.jpg"; a data URL in the browser). Thumbnails are derived from it. */
  path: string;
  /** Guard day (04:00 reset) of `at`. */
  day: string;
  /** When it was taken. */
  at: number;
  /** From the itinerary for `day` (a quest's own city for its photos). */
  city: string;
  /** One line, per photo. */
  caption?: string;
  /** ♥ one of the best of the day (any number). */
  highlight?: boolean;
  questId?: string;
  /** E.g. 'journal': the photo of the journal page. */
  todoId?: string;
  collectionIds: string[];
  source: PhotoSource;
  /** Gallery imports: where it came from, to skip it the second time. */
  origin?: string;
  addedAt: number;
}

export const newPhotoId = () => `ph-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** The city for a day: a day trip's, else the stay's. */
export const cityForDay = (trip: Trip | undefined, day: string) => (trip ? (dayTripOn(trip, day)?.city ?? stayOn(trip, day)?.city ?? '') : '');

// ---- The old containers (round 2 to round 5), read-only now ----

export interface OldMoment {
  id: string;
  day: string;
  at: number;
  city: string;
  text?: string;
  photos: string[];
  questId?: string;
  collectionId?: string;
}

export interface OldQuest {
  id: string;
  city: string;
  status: string;
  doneAt?: number;
  photos?: string[];
  /** Before round 2. */
  photo?: string;
  collectionId?: string;
}

export interface OldDay {
  day: string;
  journalPhoto?: string;
  journalAt?: number;
  todoPhotos?: Record<string, { path: string; at: number }>;
  star?: string;
  cover?: string;
}

export interface MigrationInput {
  quests: OldQuest[];
  moments: OldMoment[];
  days: OldDay[];
  /** Rows already in `photos` (from a run before, or taken since): never duplicated. */
  existing: PhotoRow[];
  cityOf: (day: string) => string;
  now: number;
  newId?: () => string;
}

export interface MigrationPlan {
  /** New rows, and existing rows that gained a tag. */
  put: PhotoRow[];
  /** Days whose star becomes their cover. */
  covers: { day: string; cover: string }[];
}

/** Journal pages saved before journalAt existed count as evening. */
export const journalTime = (d: OldDay) => d.journalAt ?? new Date(`${d.day}T21:00`).getTime();

const same = (a: PhotoRow, b: PhotoRow) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The old containers as photo rows. Moments first (they carry the real time), then quests, then
 * the to-do photos. A path seen twice stays one row, with the tags of both. Running it again
 * on its own result changes nothing.
 */
export function planPhotoMigration(i: MigrationInput): MigrationPlan {
  const newId = i.newId ?? newPhotoId;
  const byPath = new Map<string, PhotoRow>(i.existing.map((r) => [r.path, { ...r, collectionIds: [...r.collectionIds] }]));
  const before = new Map(i.existing.map((r) => [r.path, r]));

  const add = (r: Omit<PhotoRow, 'id' | 'source' | 'addedAt' | 'collectionIds'> & { collectionIds?: string[] }) => {
    const had = byPath.get(r.path);
    if (!had) {
      byPath.set(r.path, {
        id: newId(),
        path: r.path,
        day: r.day,
        at: r.at,
        city: r.city,
        ...(r.caption ? { caption: r.caption } : {}),
        ...(r.questId ? { questId: r.questId } : {}),
        ...(r.todoId ? { todoId: r.todoId } : {}),
        collectionIds: [...new Set(r.collectionIds ?? [])],
        source: 'migrated',
        addedAt: i.now,
      });
      return;
    }
    // Merge: what's there wins; tags only add.
    if (!had.caption && r.caption) had.caption = r.caption;
    if (!had.questId && r.questId) had.questId = r.questId;
    if (!had.todoId && r.todoId) had.todoId = r.todoId;
    for (const c of r.collectionIds ?? []) if (!had.collectionIds.includes(c)) had.collectionIds.push(c);
  };

  for (const m of [...i.moments].sort((a, b) => a.at - b.at)) {
    m.photos.forEach((path, n) =>
      add({
        path,
        day: m.day,
        at: m.at + n,
        city: m.city,
        caption: n === 0 ? m.text?.trim() || undefined : undefined,
        questId: m.questId,
        collectionIds: m.collectionId ? [m.collectionId] : [],
      }),
    );
  }
  for (const q of i.quests) {
    const paths = [...(q.photos ?? []), ...(q.photo && !(q.photos ?? []).includes(q.photo) ? [q.photo] : [])];
    if (!paths.length) continue;
    // A quest reopened after its photos were added has no time any more: its photos go to today.
    const at = q.doneAt ?? i.now;
    const day = dayKey(at);
    paths.forEach((path, n) =>
      add({
        path,
        day,
        at: at + n,
        city: q.city && q.city !== 'any' ? q.city : i.cityOf(day),
        questId: q.id,
        collectionIds: q.collectionId ? [q.collectionId] : [],
      }),
    );
  }
  for (const d of i.days) {
    if (d.journalPhoto) add({ path: d.journalPhoto, day: d.day, at: journalTime(d), city: i.cityOf(d.day), todoId: 'journal' });
    for (const [todoId, p] of Object.entries(d.todoPhotos ?? {})) add({ path: p.path, day: d.day, at: p.at, city: i.cityOf(d.day), todoId });
  }

  // The star of a day: its cover, and a highlight.
  const covers: MigrationPlan['covers'] = [];
  for (const d of i.days) {
    if (!d.star) continue;
    const r = byPath.get(d.star);
    if (!r) continue;
    r.highlight = true;
    if (!d.cover) covers.push({ day: d.day, cover: r.id });
  }

  const put = [...byPath.values()].filter((r) => {
    const b = before.get(r.path);
    return !b || !same(b, r);
  });
  return { put, covers };
}

// ---- Days ----

/** A day's cover: the one picked, else the first highlight, else the first photo (by time). */
export function dayCover<T extends Pick<PhotoRow, 'id' | 'at' | 'highlight'>>(photos: T[], picked?: string): T | undefined {
  const inOrder = [...photos].sort((a, b) => a.at - b.at);
  return (picked && inOrder.find((p) => p.id === picked)) || inOrder.find((p) => p.highlight) || inOrder[0];
}

/** Photos for a shot list: each filed under its own guard day. */
export function rowsFor(
  shots: { path: string; takenAt: number; source: PhotoSource; origin?: string }[],
  tags: { caption?: string; questId?: string; todoId?: string; collectionIds?: string[]; day?: string },
  cityOf: (day: string) => string,
  now: number,
  newId: () => string = newPhotoId,
): PhotoRow[] {
  return shots.map((s, n) => {
    const day = tags.day ?? dayKey(s.takenAt);
    return {
      id: newId(),
      path: s.path,
      day,
      at: s.takenAt,
      city: cityOf(day),
      ...(n === 0 && tags.caption?.trim() ? { caption: tags.caption.trim() } : {}),
      ...(tags.questId ? { questId: tags.questId } : {}),
      ...(tags.todoId ? { todoId: tags.todoId } : {}),
      collectionIds: tags.collectionIds ?? [],
      source: s.source,
      ...(s.origin ? { origin: s.origin } : {}),
      addedAt: now,
    };
  });
}
