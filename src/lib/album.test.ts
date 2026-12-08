import { describe, expect, it } from 'vitest';
import seed from '../../seed-quests.json';
import { addPhotos, applyStar, chapterKey, chapters, makeCover, migrateQuest, wall, albumPhotos, firstPhotos, quietRuns, quietStays, type DayLike, type Moment } from './album';
import { tripFromSeed, type Quest, type Seed } from './trip';

const trip = tripFromSeed(seed as Seed);
const at = (day: string, h = 12) => new Date(`${day}T${String(h).padStart(2, '0')}:00`).getTime();
const quest = (p: Partial<Quest>): Quest => ({ id: 'q', title: 'Q', category: 'food', city: 'tokyo', status: 'open', source: 'seed', addedAt: 0, ...p });
const moment = (p: Partial<Moment>): Moment => ({ id: 'm', day: '2026-12-11', at: at('2026-12-11'), city: 'tokyo', photos: ['m.jpg'], ...p });

describe('photo → photos', () => {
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

describe('photo of the day', () => {
  it('one per day: starring another replaces it, starring it again clears it', () => {
    let days: DayLike[] = [{ day: '2026-12-11' }, { day: '2026-12-12', star: 'x.jpg' }];
    days = applyStar(days, '2026-12-11', 'a.jpg');
    days = applyStar(days, '2026-12-11', 'b.jpg');
    expect(days.find((d) => d.day === '2026-12-11')!.star).toBe('b.jpg');
    expect(days.find((d) => d.day === '2026-12-12')!.star).toBe('x.jpg');
    days = applyStar(days, '2026-12-11', 'b.jpg');
    expect(days.find((d) => d.day === '2026-12-11')!.star).toBeUndefined();
    days = applyStar(days, '2026-12-13', 'c.jpg');
    expect(days.filter((d) => d.star).map((d) => d.day)).toEqual(['2026-12-12', '2026-12-13']);
  });
});

describe('album chapters', () => {
  const quests = [
    quest({ id: 'a', city: 'tokyo', status: 'done', doneAt: at('2026-12-11'), photos: ['a1', 'a2'], note: 'first' }),
    quest({ id: 'b', city: 'kagoshima', category: 'onsen', title: 'Sento', status: 'done', doneAt: at('2026-12-15') }),
    quest({ id: 'c', city: 'tokyo', status: 'done', doneAt: at('2027-01-08'), photos: ['c1'] }),
  ];
  const moments = [
    moment({ id: 'm1', day: '2026-12-12', at: at('2026-12-12', 9), photos: ['m1'] }),
    moment({ id: 'm2', day: '2027-01-09', at: at('2027-01-09'), city: 'tokyo', photos: ['m2'], collectionId: 'col-baths' }),
    moment({ id: 'm0', day: '2026-12-07', at: at('2026-12-07'), city: 'tokyo', photos: ['berlin'] }),
  ];
  const days: DayLike[] = [{ day: '2026-12-12', journalPhoto: 'j1', star: 'm1' }];

  it('splits by stay: Tokyo twice, with travel days going to the stay you arrive at', () => {
    expect(chapterKey(trip, '2026-12-13')).toBe('stay-0');
    expect(chapterKey(trip, '2026-12-14')).toBe('stay-1');
    expect(chapterKey(trip, '2027-01-11')).toBe('stay-8');
    expect(chapterKey(trip, '2027-01-12')).toBe('after');
    expect(chapterKey(trip, '2026-12-09')).toBe('before');
    const ch = chapters(trip, '2027-01-09', quests, moments, days);
    expect(ch.map((c) => `${c.key}:${c.city}`)).toEqual(['before:', 'stay-0:tokyo', 'stay-1:kagoshima', 'stay-8:tokyo']);
    const tokyo1 = ch[1];
    expect([tokyo1.from, tokyo1.to]).toEqual(['2026-12-10', '2026-12-13']);
    expect(tokyo1.facts).toBe('4 days · 1 quest');
    expect(tokyo1.cover).toBe('m1'); // the starred one beats the first photo
    expect(ch[2].facts).toBe('4 days · 1 quest · 1 bath');
    expect(ch[3].cover).toBe('c1'); // nothing starred: the first photo
    expect(ch[3].current).toBe(true);
    expect(ch[3].facts).toBe('3 days · 1 quest · 1 bath');
  });

  it('a day lists moments, finished quests and the journal page in time order', () => {
    const d = chapters(trip, '2027-01-09', quests, moments, days)[1].days.find((x) => x.day === '2026-12-12')!;
    expect(d.entries.map((e) => e.kind)).toEqual(['moment', 'journal']);
    expect(d.star).toBe('m1');
  });

  it('shows the stay you are in even before its first photo, and nothing for stays still ahead', () => {
    const ch = chapters(trip, '2026-12-19', [], [], []);
    expect(ch.map((c) => c.key)).toEqual(['stay-2']);
    expect(ch[0].days).toEqual([]);
  });

  it('the wall goes newest first with a divider per chapter', () => {
    const photos = albumPhotos(quests, moments, days, () => 'tokyo');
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
