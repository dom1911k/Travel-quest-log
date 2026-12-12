import { db, exportWeb, getMeta, setMeta } from './db';
import { Guard, isNative } from './guard';
import { cityForDay, planPhotoMigration } from './photoRows';
import type { Trip } from './trip';

export const MIGRATION_NOTICE = 'Couldn’t update the album. Nothing was lost.';

export interface MigrateDeps {
  /** Writes the full backup and resolves once it's on disk; throws if it couldn't be written. */
  backup: () => Promise<void>;
  notify: (text: string) => void;
  log: (e: unknown) => void;
  /** Tests: fail inside the transaction, after the rows were written. */
  failInside?: () => void;
  now?: () => number;
}

export type MigrateResult = 'done' | 'already' | 'nothing' | 'failed';

/** Anything from before round 6 with a photo in it. */
async function hasOldPhotos(): Promise<boolean> {
  if ((await db.moments.count()) > 0) return true;
  if (await db.quests.filter((q) => !!q.photos?.length || !!q.photo).first()) return true;
  return !!(await db.days.filter((d) => !!d.journalPhoto || !!d.star || Object.keys(d.todoPhotos ?? {}).length > 0).first());
}

/**
 * Round 6, once: copies every photo from the old containers (moments, quests, the journal page
 * and to-do photos) into `photos`, and each day's star into its cover. First a full backup
 * ("pre-photos-…json") is written and waited for; then everything is copied in one
 * transaction, and only then is it marked done. If anything fails, the transaction rolls back,
 * the old data stays as it was, a calm notice shows, and the next start tries again. The old
 * containers are left untouched, and no file is deleted.
 */
export async function migratePhotos(deps: MigrateDeps): Promise<MigrateResult> {
  const now = deps.now ?? Date.now;
  try {
    if (await getMeta('photosMigrated', false)) return 'already';
    if (!(await hasOldPhotos())) {
      await setMeta('photosMigrated', true);
      return 'nothing';
    }
    await deps.backup();
    await db.transaction('rw', [db.photos, db.days, db.meta, db.quests, db.moments], async () => {
      if (await getMeta('photosMigrated', false)) return;
      const [quests, moments, days, existing, trip] = await Promise.all([
        db.quests.toArray(),
        db.moments.toArray(),
        db.days.toArray(),
        db.photos.toArray(),
        getMeta<Trip | undefined>('trip', undefined),
      ]);
      const plan = planPhotoMigration({ quests, moments, days, existing, cityOf: (d) => cityForDay(trip, d), now: now() });
      await db.photos.bulkPut(plan.put);
      for (const c of plan.covers) await db.days.update(c.day, { cover: c.cover });
      deps.failInside?.();
      await setMeta('photosMigrated', true);
    });
    return 'done';
  } catch (e) {
    deps.log(e);
    deps.notify(MIGRATION_NOTICE);
    return 'failed';
  }
}

/** The backup before the migration: everything, as JSON, next to the daily backups. */
export async function prePhotosBackup(): Promise<void> {
  if (!isNative) return;
  const r = await Guard.backup({ web: JSON.stringify(await exportWeb()), mode: 'prePhotos' });
  if (!r.written) throw new Error('The backup before the album update wasn’t written.');
}
