import type { Table } from 'dexie';
import { db, exportWeb, getMeta, setMeta } from './db';
import { Guard, isNative, type BackupMode } from './guard';

/** What a one-time update needs from the app: kept apart so the tests can fake each. */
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

/**
 * Runs a data update once: if there's anything to change, a full backup is written first and
 * waited for; then everything changes in one transaction, which also sets `flag`. On failure the
 * transaction rolls back (nothing changes), `notice` shows, the error goes to diagnostics, and
 * the next start tries again.
 */
export async function migrateOnce(
  o: { flag: string; needed: () => Promise<boolean>; tables: Table[]; apply: (now: number) => Promise<void>; notice: string },
  deps: MigrateDeps,
): Promise<MigrateResult> {
  const now = deps.now ?? Date.now;
  try {
    if (await getMeta(o.flag, false)) return 'already';
    if (!(await o.needed())) {
      await setMeta(o.flag, true);
      return 'nothing';
    }
    await deps.backup();
    await db.transaction('rw', [...o.tables, db.meta], async () => {
      if (await getMeta(o.flag, false)) return;
      await o.apply(now());
      deps.failInside?.();
      await setMeta(o.flag, true);
    });
    return 'done';
  } catch (e) {
    deps.log(e);
    deps.notify(o.notice);
    return 'failed';
  }
}

/** The backup before an update: everything, as JSON, next to the daily backups ("pre-photos-…json"). */
export async function backupBefore(mode: Extract<BackupMode, 'prePhotos' | 'preRhythms'>): Promise<void> {
  if (!isNative) return;
  const r = await Guard.backup({ web: JSON.stringify(await exportWeb()), mode });
  if (!r.written) throw new Error('The backup before the update wasn’t written.');
}
