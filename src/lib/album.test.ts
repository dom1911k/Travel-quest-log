import { describe, expect, it } from 'vitest';
import seed from '../../seed-quests.json';
import { addPhotos, albumDays, albumPhotos, chapterKey, chapters, firstPhotos, makeCover, migrateQuest, quietRuns, quietStays, wall, type DayLike } from './album';
import type { PhotoRow } from './photoRows';
import { tripFromSeed, type Quest, type Seed } from './trip';

const trip = tripFromSeed(seed as Seed);
const at = (day: string, h = 12) => new Date(`${day}T${String(h).padStart(2, '0')}:00`).getTime();
const quest = (p: Partial<Quest>): Quest => ({ id: 'q', title: 'Q', category: 'food', city: 'tokyo', status: 'open', source: 'seed', addedAt: 0, ...p });
const row = (path: string, day: string, h: number, p: Partial<PhotoRow> = {}): PhotoRow => ({
  id: `id-${path}`,
  path,
  day,
  at: at(day, h),
  city: 'tokyo',
  collectionIds: [],
  source: 'camera',
  addedAt: 0,
  ...p,
});

describe('photo → photos (old quests)', () => {
  it('moves the single photo into photos and drops the old field', () => {
    const q = migrateQuest(quest({ photo: 'photos/a.jpg', note: 'kept' }));
    expect(q.photos).toEqual(['photos/a.jpg']);
    expect('photo' in q).toBe(false);
    expect(q.note).toBe('kept');
  });
  it('leaves quests without a photo alone and never duplicates', () => {
    const plain = quest({});
    expect(migrateQuest(plain)).toBe(plain);
    expect(migrateQuest(quest({ photo: 'a', photos: ['a', 'b'] })).photos).toEqual(['a', 'b']);
  });
  it('keeps at most six, cover first', () => {
    expect(addPhotos(['1', '2', '3', '4', '5'], ['5', '6', '7'])).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(makeCover(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b']);
  });
});

describe('album photos', () => {
  it('know what they are for and come oldest first', () => {
    const quests = [quest({ id: 'a', title: 'Toriten' })];
    const rows = [
      row('j', '2026-12-11', 20, { todoId: 'journal' }),
      row('q', '2026-12-11', 13, { questId: 'a' }),
      row('c', '2026-12-11', 9, { collectionIds: ['col-baths'] }),
      row('t', '2026-12-11', 10, { todoId: 'todo-x' }),
    ];
    const out = albumPhotos(rows, { quests, todos: [{ id: 'todo-x', title: 'Stretch' }], collections: [{ id: 'col-baths', title: 'Baths' } as never] });
    expect(out.map((p) => `${p.path}:${p.kind}:${p.title ?? ''}`)).toEqual(['c:moment:Baths', 't:journal:Stretch', 'q:quest:Toriten', 'j:journal:Journal page']);
  });
});

describe('album days', () => {
  it('the cover is the one picked, else the first highlight, else the first photo; title and note come along', () => {
    const photos = albumPhotos([row('b', '2026-12-11', 14), row('a', '2026-12-11', 9), row('h', '2026-12-11', 18, { highlight: true }), row('x', '2026-12-12', 9)]);
    const days: DayLike[] = [{ day: '2026-12-11', title: 'Tsukiji', note: 'Rain' }];
    const d = albumDays(photos, [], days);
    expect(d.get('2026-12-11')!.photos.map((p) => p.path)).toEqual(['a', 'b', 'h']);
    expect(d.get('2026-12-11')!.cover?.path).toBe('h');
    expect(d.get('2026-12-11')!.title).toBe('Tsukiji');
    expect(d.get('2026-12-12')!.cover?.path).toBe('x');
    expect(albumDays(photos, [], [{ day: '2026-12-11', cover: 'id-b' }]).get('2026-12-11')!.cover?.path).toBe('b');
    // A cover that was deleted falls back to the default.
    expect(albumDays(photos, [], [{ day: '2026-12-11', cover: 'gone' }]).get('2026-12-11')!.cover?.path).toBe('h');
  });

  it('lists the quests done that day in the order they were done, with or without photos', () => {
    const quests = [quest({ id: 'b', status: 'done', doneAt: at('2026-12-11', 15) }), quest({ id: 'a', status: 'done', doneAt: at('2026-12-11', 11) }), quest({ id: 'o' })];
    const d = albumDays([], quests, []).get('2026-12-11')!;
    expect(d.quests.map((q) => q.id)).toEqual(['a', 'b']);
    expect(d.photos).toEqual([]);
  });
});

describe('album chapters', () => {
  const quests = [
    quest({ id: 'a', city: 'tokyo', status: 'done', doneAt: at('2026-12-11'), note: 'first' }),
    quest({ id: 'b', city: 'kagoshima', category: 'onsen', title: 'Sento', status: 'done', doneAt: at('2026-12-15') }),
    quest({ id: 'c', city: 'tokyo', status: 'done', doneAt: at('2027-01-08') }),
  ];
  const rows = [
    row('a1', '2026-12-11', 12, { questId: 'a' }),
    row('a2', '2026-12-11', 13, { questId: 'a' }),
    row('m1', '2026-12-12', 9, { highlight: true }),
    row('j1', '2026-12-12', 21, { todoId: 'journal' }),
    row('c1', '2027-01-08', 12, { questId: 'c' }),
    row('m2', '2027-01-09', 12, { collectionIds: ['col-baths'] }),
    row('berlin', '2026-12-07', 12),
  ];
  const photos = albumPhotos(rows, { quests });

  it('splits by stay: Tokyo twice, with travel days going to the stay you arrive at', () => {
    expect(chapterKey(trip, '2026-12-13')).toBe('stay-0');
    expect(chapterKey(trip, '2026-12-14')).toBe('stay-1');
    expect(chapterKey(trip, '2027-01-11')).toBe('stay-8');
    expect(chapterKey(trip, '2027-01-12')).toBe('after');
    expect(chapterKey(trip, '2026-12-09')).toBe('before');
    const ch = chapters(trip, '2027-01-09', photos, quests, []);
    expect(ch.map((c) => `${c.key}:${c.city}`)).toEqual(['before:', 'stay-0:tokyo', 'stay-1:kagoshima', 'stay-8:tokyo']);
    const tokyo1 = ch[1];
    expect([tokyo1.from, tokyo1.to]).toEqual(['2026-12-10', '2026-12-13']);
    expect(tokyo1.facts).toBe('4 days · 1 quest');
    expect(tokyo1.cover).toBe('m1'); // the highlight beats the first photo
    expect(ch[2].facts).toBe('4 days · 1 quest · 1 bath');
    expect(ch[3].cover).toBe('c1'); // no highlight: the first photo
    expect(ch[3].current).toBe(true);
    expect(ch[3].facts).toBe('3 days · 1 quest · 1 bath');
  });

  it('a day has its photos in time order, the journal page among them', () => {
    const d = chapters(trip, '2027-01-09', photos, quests, [])[1].days.find((x) => x.day === '2026-12-12')!;
    expect(d.photos.map((p) => `${p.path}:${p.kind}`)).toEqual(['m1:moment', 'j1:journal']);
    expect(d.cover?.path).toBe('m1');
  });

  it('shows the stay you are in even before its first photo, and nothing for stays still ahead', () => {
    const ch = chapters(trip, '2026-12-19', [], [], []);
    expect(ch.map((c) => c.key)).toEqual(['stay-2']);
    expect(ch[0].days).toEqual([]);
  });

  it('the wall goes newest first with a divider per chapter', () => {
    expect(wall(trip, photos).map((g) => `${g.key}:${g.photos.length}`)).toEqual(['stay-8:2', 'stay-0:4', 'before:1']);
  });
});

describe('the wall in pages', () => {
  it('shows the first n photos and keeps their groups', () => {
    const g = [
      { key: 'a', photos: [1, 2, 3] },
      { key: 'b', photos: [4, 5] },
      { key: 'c', photos: [6] },
    ];
    expect(firstPhotos(g, 4)).toEqual([
      { key: 'a', photos: [1, 2, 3] },
      { key: 'b', photos: [4] },
    ]);
    expect(firstPhotos(g, 60)).toEqual(g);
    expect(firstPhotos(g, 0)).toEqual([]);
  });
});

describe('quiet days in the story', () => {
  it('collapses past days with nothing saved into runs, split at work days', () => {
    const filled = new Set(['2026-12-14', '2026-12-15']);
    // Kagoshima, Dec 14–17; today is Dec 19, so every day of it is past.
    expect(quietRuns('2026-12-14', '2026-12-17', '2026-12-19', filled, trip.workdays)).toEqual([{ from: '2026-12-16', to: '2026-12-17', work: true }]);
    expect(quietRuns('2026-12-10', '2026-12-13', '2026-12-19', new Set(['2026-12-11']), trip.workdays)).toEqual([
      { from: '2026-12-10', to: '2026-12-10', work: false },
      { from: '2026-12-12', to: '2026-12-13', work: false },
    ]);
  });

  it('leaves today and the days ahead alone', () => {
    expect(quietRuns('2026-12-14', '2026-12-17', '2026-12-16', new Set(), trip.workdays)).toEqual([{ from: '2026-12-14', to: '2026-12-15', work: false }]);
    expect(quietRuns('2026-12-14', '2026-12-17', '2026-12-14', new Set(), trip.workdays)).toEqual([]);
  });

  it('a stay that has begun with nothing in it is one line; stays ahead and shown ones are left out', () => {
    const q = quietStays(trip, '2026-12-19', [{ key: 'stay-2' }]);
    expect(q.map((s) => `${s.key}:${s.from}–${s.to}:${s.work}`)).toEqual(['stay-0:2026-12-10–2026-12-13:false', 'stay-1:2026-12-14–2026-12-17:false']);
  });
});
