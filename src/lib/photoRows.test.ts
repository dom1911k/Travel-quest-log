import { describe, expect, it } from 'vitest';
import { dayCover, planPhotoMigration, rowsFor, type MigrationInput, type OldDay, type OldMoment, type OldQuest, type PhotoRow } from './photoRows';

const at = (s: string) => new Date(s).getTime();
const ids = () => {
  let n = 0;
  return () => `id${++n}`;
};
const NOW = at('2026-12-12T08:00');

// Everything the old app could hold, at once.
const moments: OldMoment[] = [
  { id: 'm3', day: '2026-12-11', at: at('2026-12-11T10:12'), city: 'tokyo', text: '  Tsukiji in the rain ', photos: ['photos/m3a.jpg', 'photos/m3b.jpg', 'photos/m3c.jpg'] },
  { id: 'm0', day: '2026-12-11', at: at('2026-12-11T09:00'), city: 'tokyo', photos: ['photos/m0.jpg'] },
  { id: 'mc', day: '2026-12-10', at: at('2026-12-10T19:00'), city: 'tokyo', text: 'Sento', photos: ['photos/bath.jpg'], collectionId: 'col-baths' },
  // The same photo as the quest's below.
  { id: 'mq', day: '2026-12-11', at: at('2026-12-11T13:05'), city: 'tokyo', text: 'Crispy', photos: ['photos/shared.jpg'], collectionId: 'col-food' },
];
const quests: OldQuest[] = [
  { id: 'toriten', city: 'tokyo', status: 'done', doneAt: at('2026-12-11T13:00'), photos: ['photos/q1.jpg', 'photos/shared.jpg'], collectionId: 'col-eat' },
  { id: 'anywhere', city: 'any', status: 'done', doneAt: at('2026-12-12T02:30'), photos: ['photos/late.jpg'] },
  { id: 'reopened', city: 'tokyo', status: 'open', photos: ['photos/reopened.jpg'] },
  { id: 'legacy', city: 'tokyo', status: 'done', doneAt: at('2026-12-10T15:00'), photo: 'photos/legacy.jpg' },
  { id: 'none', city: 'tokyo', status: 'done', doneAt: at('2026-12-10T16:00') },
];
const days: OldDay[] = [
  { day: '2026-12-10', journalPhoto: 'photos/j10.jpg', journalAt: at('2026-12-10T22:15'), star: 'photos/legacy.jpg' },
  { day: '2026-12-11', journalPhoto: 'photos/j11.jpg', todoPhotos: { stretch: { path: 'photos/stretch.jpg', at: at('2026-12-11T07:30') } }, star: 'photos/m3b.jpg' },
  { day: '2026-12-09', star: 'photos/j09.jpg', journalPhoto: 'photos/j09.jpg', journalAt: at('2026-12-09T23:00') },
  { day: '2026-12-08', star: 'photos/gone.jpg' },
];
const input = (over: Partial<MigrationInput> = {}): MigrationInput => ({
  quests,
  moments,
  days,
  existing: [],
  cityOf: (d) => (d === '2026-12-11' ? 'tokyo' : 'kyoto'),
  now: NOW,
  newId: ids(),
  ...over,
});
const byPath = (rows: PhotoRow[]) => new Map(rows.map((r) => [r.path, r]));

describe('moving the old photos into photos', () => {
  const plan = planPhotoMigration(input());
  const rows = byPath(plan.put);

  it('makes exactly one row per photo, and loses none', () => {
    const every = [
      ...moments.flatMap((m) => m.photos),
      ...quests.flatMap((q) => [...(q.photos ?? []), ...(q.photo ? [q.photo] : [])]),
      ...days.flatMap((d) => [d.journalPhoto, ...Object.values(d.todoPhotos ?? {}).map((p) => p.path)].filter((p): p is string => !!p)),
    ];
    expect(new Set(plan.put.map((r) => r.path))).toEqual(new Set(every));
    expect(plan.put.length).toBe(new Set(every).size);
    expect(new Set(plan.put.map((r) => r.id)).size).toBe(plan.put.length);
    expect(plan.put.every((r) => r.source === 'migrated' && r.addedAt === NOW)).toBe(true);
  });

  it('a moment with three photos and a line: the line goes on the first only, times one apart', () => {
    const [a, b, c] = ['photos/m3a.jpg', 'photos/m3b.jpg', 'photos/m3c.jpg'].map((p) => rows.get(p)!);
    expect(a).toMatchObject({ day: '2026-12-11', at: at('2026-12-11T10:12'), city: 'tokyo', caption: 'Tsukiji in the rain', collectionIds: [] });
    expect(b.at).toBe(a.at + 1);
    expect(c.at).toBe(a.at + 2);
    expect(b.caption).toBeUndefined();
    expect(c.caption).toBeUndefined();
  });

  it('a moment without a line gets no caption', () => {
    expect(rows.get('photos/m0.jpg')).toMatchObject({ day: '2026-12-11', at: at('2026-12-11T09:00') });
    expect('caption' in rows.get('photos/m0.jpg')!).toBe(false);
  });

  it('a quest’s photos are tagged with it and filed on the day it was done; its note stays on the quest', () => {
    expect(rows.get('photos/q1.jpg')).toMatchObject({ questId: 'toriten', day: '2026-12-11', at: at('2026-12-11T13:00'), collectionIds: ['col-eat'] });
    expect(rows.get('photos/q1.jpg')!.caption).toBeUndefined();
    // Done at 02:30: still the day before (04:00 reset). A quest for "anywhere" takes the day's city.
    expect(rows.get('photos/late.jpg')).toMatchObject({ questId: 'anywhere', day: '2026-12-11', city: 'tokyo' });
    // The single photo from before round 2 comes along too.
    expect(rows.get('photos/legacy.jpg')).toMatchObject({ questId: 'legacy', day: '2026-12-10' });
    // A quest reopened since: its photo is kept, filed now.
    expect(rows.get('photos/reopened.jpg')).toMatchObject({ questId: 'reopened', at: NOW, day: '2026-12-12' });
  });

  it('the journal page and other to-do photos keep their to-do and time', () => {
    expect(rows.get('photos/j10.jpg')).toMatchObject({ todoId: 'journal', day: '2026-12-10', at: at('2026-12-10T22:15'), city: 'kyoto' });
    // Saved before journalAt existed: evening.
    expect(rows.get('photos/j11.jpg')).toMatchObject({ todoId: 'journal', at: at('2026-12-11T21:00') });
    expect(rows.get('photos/stretch.jpg')).toMatchObject({ todoId: 'stretch', day: '2026-12-11', at: at('2026-12-11T07:30') });
  });

  it('a moment in a collection keeps it', () => {
    expect(rows.get('photos/bath.jpg')).toMatchObject({ collectionIds: ['col-baths'], caption: 'Sento', day: '2026-12-10' });
  });

  it('the same photo in two places is one row with both tags; the moment’s time and line win', () => {
    expect(plan.put.filter((r) => r.path === 'photos/shared.jpg')).toHaveLength(1);
    expect(rows.get('photos/shared.jpg')).toMatchObject({ at: at('2026-12-11T13:05'), caption: 'Crispy', questId: 'toriten', collectionIds: ['col-food', 'col-eat'] });
  });

  it('each star becomes the day’s cover and a highlight, whatever it was a photo of', () => {
    const cover = new Map(plan.covers.map((c) => [c.day, c.cover]));
    expect(cover.get('2026-12-10')).toBe(rows.get('photos/legacy.jpg')!.id); // a quest photo
    expect(cover.get('2026-12-11')).toBe(rows.get('photos/m3b.jpg')!.id); // a moment photo
    expect(cover.get('2026-12-09')).toBe(rows.get('photos/j09.jpg')!.id); // a journal page
    expect(cover.has('2026-12-08')).toBe(false); // starred a photo that's no longer anywhere
    expect(plan.put.filter((r) => r.highlight).map((r) => r.path).sort()).toEqual(['photos/j09.jpg', 'photos/legacy.jpg', 'photos/m3b.jpg']);
  });

  it('running it again on its own result changes nothing', () => {
    const daysAfter = days.map((d) => ({ ...d, cover: plan.covers.find((c) => c.day === d.day)?.cover }));
    const again = planPhotoMigration(input({ existing: plan.put, days: daysAfter }));
    expect(again).toEqual({ put: [], covers: [] });
  });

  it('photos added since are never duplicated, and keep what they have', () => {
    const mine: PhotoRow = { id: 'new', path: 'photos/m0.jpg', day: '2026-12-11', at: 1, city: 'x', caption: 'Mine', collectionIds: ['col-a'], source: 'camera', addedAt: 5 };
    const p = planPhotoMigration(input({ existing: [mine] }));
    const r = p.put.filter((x) => x.path === 'photos/m0.jpg');
    expect(r).toHaveLength(0); // nothing to add to it
    const withTag = planPhotoMigration(input({ existing: [{ ...mine, path: 'photos/bath.jpg' }] }));
    expect(withTag.put.find((x) => x.path === 'photos/bath.jpg')).toMatchObject({ id: 'new', caption: 'Mine', at: 1, collectionIds: ['col-a', 'col-baths'], source: 'camera' });
  });
});

describe('the day’s cover', () => {
  const p = (id: string, h: number, highlight?: boolean) => ({ id, at: at(`2026-12-11T${String(h).padStart(2, '0')}:00`), highlight });
  it('is the one picked, else the first highlight, else the first photo', () => {
    const photos = [p('c', 15, true), p('a', 9), p('b', 12, true)];
    expect(dayCover(photos, 'a')?.id).toBe('a');
    expect(dayCover(photos)?.id).toBe('b');
    expect(dayCover(photos, 'deleted')?.id).toBe('b');
    expect(dayCover([p('y', 14), p('x', 10)])?.id).toBe('x');
    expect(dayCover([])).toBeUndefined();
  });
});

describe('filing new photos', () => {
  const shot = (s: string) => ({ path: s, takenAt: at(s), source: 'gallery' as const });
  it('each under the guard day of its own time: the day turns at 04:00, not midnight', () => {
    const rows = rowsFor([shot('2026-12-11T23:59'), shot('2026-12-12T00:30'), shot('2026-12-12T03:59'), shot('2026-12-12T04:00')], { caption: ' Night out ' }, () => 'tokyo', NOW, ids());
    expect(rows.map((r) => r.day)).toEqual(['2026-12-11', '2026-12-11', '2026-12-11', '2026-12-12']);
    expect(rows.map((r) => r.caption)).toEqual(['Night out', undefined, undefined, undefined]);
    expect(rows.every((r) => r.source === 'gallery' && r.city === 'tokyo')).toBe(true);
  });
  it('a to-do photo goes on the day it was asked for', () => {
    expect(rowsFor([shot('2026-12-12T05:00')], { todoId: 'journal', day: '2026-12-11' }, () => '', NOW, ids())[0]).toMatchObject({ day: '2026-12-11', todoId: 'journal' });
  });
});
