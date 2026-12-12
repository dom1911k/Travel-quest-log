import { db, getMeta } from './db';
import { backupBefore, migrateOnce, type MigrateDeps, type MigrateResult } from './migrate';
import { cityForDay, planPhotoMigration } from './photoRows';
import { isOldSchedule, migrateTodo } from './todos';
import type { Trip } from './trip';

export type { MigrateDeps, MigrateResult } from './migrate';

export const MIGRATION_NOTICE = 'Couldn’t update the album. Nothing was lost.';
export const RHYTHMS_NOTICE = 'Couldn’t update the to-dos. Nothing was lost.';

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
export function migratePhotos(deps: MigrateDeps): Promise<MigrateResult> {
  return migrateOnce(
    {
      flag: 'photosMigrated',
      needed: hasOldPhotos,
      tables: [db.photos, db.days, db.quests, db.moments],
      notice: MIGRATION_NOTICE,
      apply: async (now) => {
        const [quests, moments, days, existing, trip] = await Promise.all([
          db.quests.toArray(),
          db.moments.toArray(),
          db.days.toArray(),
          db.photos.toArray(),
          getMeta<Trip | undefined>('trip', undefined),
        ]);
        const plan = planPhotoMigration({ quests, moments, days, existing, cityOf: (d) => cityForDay(trip, d), now });
        await db.photos.bulkPut(plan.put);
        for (const c of plan.covers) await db.days.update(c.day, { cover: c.cover });
      },
    },
    deps,
  );
}

/**
 * Round 7, once: "every n days" (fixed) and "n days after the last time" become one rhythm,
 * every n days counted from the last tick. A backup ("pre-rhythms-…json") first, then one
 * transaction; ticks aren't touched.
 */
export function migrateRhythms(deps: MigrateDeps): Promise<MigrateResult> {
  return migrateOnce(
    {
      flag: 'rhythmsMigrated',
      needed: async () => !!(await db.todos.filter((t) => isOldSchedule(t.schedule)).first()),
      tables: [db.todos],
      notice: RHYTHMS_NOTICE,
      apply: async () => {
        const old = await db.todos.filter((t) => isOldSchedule(t.schedule)).toArray();
        await db.todos.bulkPut(old.map((t) => migrateTodo(t)));
      },
    },
    deps,
  );
}

export const prePhotosBackup = () => backupBefore('prePhotos');
export const preRhythmsBackup = () => backupBefore('preRhythms');
