import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';

describe('upgrading the database to round 4', () => {
  it('moves the habit flags into done, renames quest values, keeps the rest, and makes the built-in to-dos', async () => {
    // The database as round 3 left it.
    const old = new Dexie('japanquest');
    old.version(1).stores({ quests: 'id, city, category, status, doneAt', days: 'day', meta: 'key' });
    old.version(2).stores({ omiyage: 'id, bought' });
    old.version(3).stores({ moments: 'id, day, at, collectionId, questId' });
    await old.open();
    await old.table('days').bulkPut([
      { day: '2026-12-10', moved: true, journal: true, journalAt: 123, journalPhoto: 'photos/a.jpg', star: 'photos/a.jpg' },
      { day: '2026-12-11', laptopPacked: true, moved: false, questId: 'q1' },
    ]);
    await old.table('quests').bulkPut([
      { id: 'my-1', title: 'Tea shop', city: 'tokyo', category: 'shops', status: 'open', source: 'user', addedAt: 1 },
      { id: 'kag-shochu', title: 'Shochu', city: 'kagoshima', category: 'food', status: 'skipped', source: 'seed', addedAt: 1 },
    ]);
    old.close();

    const { db } = await import('./db');
    await db.open();
    const d10 = await db.days.get('2026-12-10');
    expect(d10).toEqual({ day: '2026-12-10', journalAt: 123, journalPhoto: 'photos/a.jpg', star: 'photos/a.jpg', done: { moved: new Date('2026-12-10T12:00').getTime(), journal: 123 } });
    const d11 = await db.days.get('2026-12-11');
    expect(d11).toEqual({ day: '2026-12-11', questId: 'q1', done: { laptopPacked: new Date('2026-12-11T12:00').getTime() } });
    const todos = await db.todos.orderBy('order').toArray();
    expect(todos.map((t) => t.id)).toEqual(['moved', 'journal', 'laptopPacked']);
    expect((await db.meta.get('todosMade'))?.value).toBe(true);
    // Part C: your own quests are "mine", "Not for me" is "dismissed".
    expect(await db.quests.get('my-1')).toMatchObject({ source: 'mine', status: 'open' });
    expect(await db.quests.get('kag-shochu')).toMatchObject({ source: 'seed', status: 'dismissed' });
    db.close();
  });
});
