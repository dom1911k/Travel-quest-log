import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, exportWeb, getMeta, importWeb } from './db';
import { MIGRATION_NOTICE, migratePhotos } from './migratePhotos';
import type { Backup } from './backup';

const at = (s: string) => new Date(s).getTime();

/** The phone as round 5 left it: photos in moments, quests and days. */
async function oldData() {
  await db.quests.bulkPut([
    { id: 'toriten', title: 'Toriten', category: 'food', city: 'tokyo', status: 'done', source: 'seed', addedAt: 0, doneAt: at('2026-12-11T13:00'), note: 'crispy', photos: ['photos/q1.jpg', 'photos/q2.jpg'] },
    { id: 'open', title: 'Open', category: 'food', city: 'tokyo', status: 'open', source: 'seed', addedAt: 0 },
  ] as never[]);
  await db.moments.bulkPut([
    { id: 'm1', day: '2026-12-11', at: at('2026-12-11T10:12'), city: 'tokyo', text: 'Rain', photos: ['photos/m1.jpg', 'photos/m2.jpg', 'photos/m3.jpg'] },
    { id: 'm2', day: '2026-12-10', at: at('2026-12-10T19:00'), city: 'tokyo', photos: ['photos/bath.jpg'], collectionId: 'col-baths' },
  ]);
  await db.days.bulkPut([
    { day: '2026-12-11', journalPhoto: 'photos/j.jpg', journalAt: at('2026-12-11T22:00'), star: 'photos/m2.jpg', done: { journal: at('2026-12-11T22:00') } },
    { day: '2026-12-10', todoPhotos: { stretch: { path: 'photos/s.jpg', at: at('2026-12-10T07:00'), title: 'Stretch' } } },
  ] as never[]);
}

const snapshot = async () => ({ quests: await db.quests.toArray(), moments: await db.moments.toArray(), days: await db.days.toArray() });

function deps(over: Partial<Parameters<typeof migratePhotos>[0]> = {}) {
  const calls: string[] = [];
  return {
    calls,
    d: {
      backup: vi.fn(async () => {
        // The backup is written (and waited for) before any row is.
        calls.push(`backup:${await db.photos.count()}`);
      }),
      notify: vi.fn((t: string) => void calls.push(`notify:${t}`)),
      log: vi.fn(),
      now: () => at('2026-12-12T08:00'),
      ...over,
    },
  };
}

beforeEach(async () => {
  await db.open();
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('the album update at startup', () => {
  it('with nothing to move, only marks itself done (no backup needed)', async () => {
    const { d } = deps();
    expect(await migratePhotos(d)).toBe('nothing');
    expect(d.backup).not.toHaveBeenCalled();
    expect(await getMeta('photosMigrated', false)).toBe(true);
  });

  it('a failure inside rolls everything back: old data intact, no photos, not marked done, a calm notice', async () => {
    await oldData();
    const before = await snapshot();
    const { d, calls } = deps({ failInside: () => { throw new Error('disk full'); } });
    expect(await migratePhotos(d)).toBe('failed');
    expect(await db.photos.count()).toBe(0);
    expect(await snapshot()).toEqual(before);
    expect(await getMeta('photosMigrated', false)).toBe(false);
    expect(calls).toEqual(['backup:0', `notify:${MIGRATION_NOTICE}`]);
    expect(MIGRATION_NOTICE).toBe('Couldn’t update the album. Nothing was lost.');
    expect(d.log).toHaveBeenCalledWith(expect.objectContaining({ message: 'disk full' }));
  });

  it('if the backup can’t be written, nothing is touched and it tries again next time', async () => {
    await oldData();
    const before = await snapshot();
    const { d } = deps({ backup: vi.fn(async () => { throw new Error('no space'); }) });
    expect(await migratePhotos(d)).toBe('failed');
    expect(d.notify).toHaveBeenCalledWith(MIGRATION_NOTICE);
    expect(await db.photos.count()).toBe(0);
    expect(await snapshot()).toEqual(before);
    // Next start: it works.
    const ok = deps();
    expect(await migratePhotos(ok.d)).toBe('done');
    expect(await db.photos.count()).toBe(8);
  });

  it('moves every photo once, after the backup, keeps the old containers, and does nothing the second time', async () => {
    await oldData();
    const before = await snapshot();
    const { d, calls } = deps();
    expect(await migratePhotos(d)).toBe('done');
    expect(calls).toEqual(['backup:0']);
    const rows = await db.photos.orderBy('at').toArray();
    expect(rows.map((r) => r.path)).toEqual(['photos/s.jpg', 'photos/bath.jpg', 'photos/m1.jpg', 'photos/m2.jpg', 'photos/m3.jpg', 'photos/q1.jpg', 'photos/q2.jpg', 'photos/j.jpg']);
    expect(await db.photos.where('day').equals('2026-12-11').count()).toBe(6);
    expect(await db.photos.where('questId').equals('toriten').count()).toBe(2);
    expect(await db.photos.where('collectionIds').equals('col-baths').count()).toBe(1);
    expect(rows.find((r) => r.path === 'photos/m1.jpg')!.caption).toBe('Rain');
    const star = rows.find((r) => r.path === 'photos/m2.jpg')!;
    expect(star.highlight).toBe(true);
    expect((await db.days.get('2026-12-11'))!.cover).toBe(star.id);
    expect((await db.quests.get('toriten'))!.note).toBe('crispy');
    // The old containers are left as they were (apart from the day's new cover).
    const after = await snapshot();
    expect(after.quests).toEqual(before.quests);
    expect(after.moments).toEqual(before.moments);
    expect(after.days.map(({ cover: _, ...d }) => d)).toEqual(before.days);

    const again = deps();
    expect(await migratePhotos(again.d)).toBe('already');
    expect(again.d.backup).not.toHaveBeenCalled();
    expect(await db.photos.orderBy('at').toArray()).toEqual(rows);
  });
});

describe('restoring a backup', () => {
  it('an export from before round 6 goes through the same mapping', async () => {
    await oldData();
    const web = await exportWeb();
    const { photos: _, ...old } = web;
    await Promise.all(db.tables.map((t) => t.clear()));
    await importWeb(old as Backup['web']);
    expect(await db.photos.count()).toBe(8);
    expect(await getMeta('photosMigrated', false)).toBe(true);
    const star = await db.photos.where('path').equals('photos/m2.jpg').first();
    expect((await db.days.get('2026-12-11'))!.cover).toBe(star!.id);
  });

  it('a round 6 export brings its photos back as they were', async () => {
    await oldData();
    await migratePhotos(deps().d);
    await db.photos.where('path').equals('photos/m3.jpg').modify({ caption: 'Edited since' });
    // Deleted since the update: the old moment still names it, the photos table doesn't.
    await db.photos.where('path').equals('photos/q2.jpg').delete();
    const web = await exportWeb();
    const rows = await db.photos.orderBy('at').toArray();
    await Promise.all(db.tables.map((t) => t.clear()));
    await importWeb(web);
    expect(await db.photos.orderBy('at').toArray()).toEqual(rows);
    expect(await db.photos.count()).toBe(7);
  });
});

describe('quests and their photos', () => {
  it('unlinking a photo from a quest keeps it in the album; undoing a Done only takes away what came with it', async () => {
    const { addPhotos, markDoneUndoable, setQuestPhotos } = await import('./db');
    await db.quests.put({ id: 'q', title: 'Q', category: 'food', city: 'tokyo', status: 'open', source: 'seed', addedAt: 0 } as never);
    const [old] = await addPhotos(['photos/already.jpg'], { caption: 'Earlier' });
    const undo = await markDoneUndoable('q', 'nice', ['photos/already.jpg', 'photos/new.jpg']);
    expect((await db.photos.where('questId').equals('q').toArray()).map((p) => p.path).sort()).toEqual(['photos/already.jpg', 'photos/new.jpg']);
    await undo();
    expect((await db.quests.get('q'))!.status).toBe('open');
    expect(await db.photos.toArray()).toEqual([old]);

    await setQuestPhotos('q', ['photos/already.jpg']);
    expect((await db.photos.get(old.id))!.questId).toBe('q');
    await setQuestPhotos('q', []);
    expect(await db.photos.get(old.id)).toEqual(old);
  });
});
