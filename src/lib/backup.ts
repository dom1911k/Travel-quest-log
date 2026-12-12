import type { NativeExport } from './guard';

/** Everything the app keeps, in one file. Photos are referenced by path (the zip export carries them). */
export interface Backup {
  app: 'japan-quest';
  format: 1;
  exportedAt: number;
  appVersion?: string;
  web: {
    quests: unknown[];
    days: unknown[];
    omiyage: unknown[];
    meta: { key: string; value: unknown }[];
    /** Since round 2; older exports have none. */
    moments?: unknown[];
    /** Since round 4; older exports have habit flags on days instead. */
    todos?: unknown[];
    /** Since round 6: one row per photo. Older exports go through the same mapping as the migration. */
    photos?: unknown[];
  };
  native?: NativeExport;
}

export function backupName(now: Date, zip: boolean): string {
  const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return `japan-quest-${d}.${zip ? 'zip' : 'json'}`;
}

/** Parses and checks an export. Throws a readable error for anything else. */
export function parseBackup(text: string): Backup {
  let o: unknown;
  try {
    o = JSON.parse(text);
  } catch {
    throw new Error('This file isn’t JSON.');
  }
  const b = o as Partial<Backup>;
  if (!b || b.app !== 'japan-quest' || !b.web) {
    if (o && typeof o === 'object' && ('quests' in o || 'itinerary' in o)) {
      throw new Error('This is a quests file, not a backup. Use “Import a quests file” in Settings.');
    }
    throw new Error('This isn’t a Japan Quest export.');
  }
  if (b.format !== 1) throw new Error(`Made by a newer version of the app (format ${String(b.format)}). Update first.`);
  for (const k of ['quests', 'days', 'omiyage', 'meta'] as const) {
    if (!Array.isArray(b.web[k])) throw new Error(`The export is missing its ${k}.`);
  }
  return b as Backup;
}
