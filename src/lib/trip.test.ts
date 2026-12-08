import { describe, expect, it } from 'vitest';
import seed from '../../seed-quests.json';
import {
  addDays,
  ago,
  dayInfo,
  dayKey,
  durationMinutes,
  fits,
  isCarDay,
  isLongHike,
  isOnsen,
  isWorkday,
  lastDone,
  mergeQuests,
  eyeOutFor,
  onTheWay,
  stayOn,
  suggest,
  tripFromSeed,
  visitContext,
  type Answers,
  type Quest,
  type Seed,
} from './trip';

const trip = tripFromSeed(seed as Seed);

const q = (over: Partial<Quest>): Quest => ({
  id: 'x',
  city: 'kagoshima',
  category: 'food',
  title: 'X',
  status: 'open',
  source: 'seed',
  addedAt: 0,
  ...over,
});

/** Deterministic "random" for tests. */
function seeded(n = 1): () => number {
  let s = n;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

describe('dayKey', () => {
  it('starts the day at 04:00 local time', () => {
    expect(dayKey(new Date(2026, 11, 14, 3, 59).getTime())).toBe('2026-12-13');
    expect(dayKey(new Date(2026, 11, 14, 4, 0).getTime())).toBe('2026-12-14');
    expect(dayKey(new Date(2027, 0, 1, 1, 0).getTime())).toBe('2026-12-31');
  });
  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });
});

describe('itinerary', () => {
  it('finds the city, arriving on travel days', () => {
    expect(stayOn(trip, '2026-12-09')?.city).toBe('tokyo'); // flight day, before the trip
    expect(stayOn(trip, '2026-12-13')?.city).toBe('tokyo');
    expect(stayOn(trip, '2026-12-14')?.city).toBe('kagoshima'); // travel day
    expect(stayOn(trip, '2026-12-31')?.city).toBe('shonan');
    expect(stayOn(trip, '2027-01-11')?.label).toBe('Tokyo (Oimachi)'); // flying home
  });
  it('knows workdays and car days', () => {
    expect(isWorkday(trip, '2026-12-16')).toBe(true);
    expect(isWorkday(trip, '2026-12-15')).toBe(false);
    expect(isCarDay(trip, '2026-12-18')).toBe(true);
    expect(isCarDay(trip, '2026-12-25')).toBe(true);
    expect(isCarDay(trip, '2026-12-26')).toBe(false);
  });
});

describe('dayInfo', () => {
  it('adds the day trip and lets a chosen city win', () => {
    expect(dayInfo(trip, '2026-12-12')).toMatchObject({ city: 'tokyo', cities: ['tokyo', 'niigata'], workday: false });
    expect(dayInfo(trip, '2026-12-23')).toMatchObject({ city: 'miyazaki', workday: true, carDay: true });
    expect(dayInfo(trip, '2026-12-15', 'kirishima')).toMatchObject({ city: 'kirishima', label: 'Kirishima', overridden: true });
  });
});

describe('durationMinutes', () => {
  it('reads the seed formats', () => {
    expect(durationMinutes('15m')).toBe(15);
    expect(durationMinutes('1h')).toBe(60);
    expect(durationMinutes('1-2h')).toBe(120);
    expect(durationMinutes('2-3h')).toBe(180);
    expect(durationMinutes('half-day')).toBe(240);
    expect(durationMinutes(undefined)).toBe(60);
  });
});

describe('Give me a day', () => {
  const dry: Answers = { weather: 'dry', energy: 'medium', time: 'half', who: 'solo' };
  const ctx = { day: '2026-12-15', cities: ['kagoshima'], carDay: false };

  it('respects carOnly, date hints, weather, energy and time', () => {
    expect(fits(q({ carOnly: true }), ctx, dry)).toBe(false);
    expect(fits(q({ carOnly: true }), { ...ctx, carDay: true }, dry)).toBe(true);
    expect(fits(q({ dateHint: '2026-12-30..2026-12-31' }), ctx, dry)).toBe(false);
    expect(fits(q({ dateHint: '2026-12-30..2026-12-31' }), { ...ctx, day: '2026-12-31' }, dry)).toBe(true);
    expect(fits(q({ weather: 'dry' }), ctx, { ...dry, weather: 'rain' })).toBe(false);
    expect(fits(q({ energy: 'medium' }), ctx, { ...dry, energy: 'low' })).toBe(false);
    expect(fits(q({ duration: '2-3h' }), ctx, { ...dry, time: '1h' })).toBe(false);
    expect(fits(q({ status: 'skipped' }), ctx, dry)).toBe(false);
  });

  it('gives 2–3 city quests plus one wildcard from the seed', () => {
    const quests = mergeQuests([], (seed as Seed).quests!).quests;
    const r = suggest(quests, ctx, dry, seeded());
    const wild = r.filter((x) => x.category === 'wildcard');
    expect(r.length).toBeGreaterThanOrEqual(3);
    expect(r.length).toBeLessThanOrEqual(4);
    expect(wild).toHaveLength(1);
    expect(r.filter((x) => x.city === 'kagoshima').length).toBeGreaterThanOrEqual(2);
  });

  it('prefers quests not done yet, and date-bound ones first', () => {
    const quests = [
      q({ id: 'done', status: 'done' }),
      q({ id: 'a' }),
      q({ id: 'b' }),
      q({ id: 'c' }),
      q({ id: 'hint', dateHint: '2026-12-15' }),
      q({ id: 'w', city: 'any', category: 'wildcard' }),
    ];
    const r = suggest(quests, ctx, dry, seeded(7)).map((x) => x.id);
    expect(r[0]).toBe('hint');
    expect(r).not.toContain('done');
    expect(r).toContain('w');
  });

  it('never offers a quest that is already picked for the other day', () => {
    const quests = ['a', 'b', 'c'].map((id) => q({ id }));
    const r = suggest(quests, ctx, dry, seeded(), new Set(), new Set(['a']));
    expect(r.map((x) => x.id).sort()).toEqual(['b', 'c']);
  });

  it('fills with wildcards when the city has little that fits', () => {
    const quests = [q({ id: 'a' }), q({ id: 'w1', city: 'any', category: 'wildcard' }), q({ id: 'w2', city: 'any', category: 'wildcard' }), q({ id: 'w3', city: 'any', category: 'wildcard' })];
    expect(suggest(quests, ctx, dry, seeded())).toHaveLength(3);
  });

  it('a shuffle shows different quests when there are any', () => {
    const quests = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => q({ id }));
    const first = suggest(quests, ctx, dry, seeded(3));
    const second = suggest(quests, ctx, dry, seeded(3), new Set(first.map((x) => x.id)));
    expect(second.map((x) => x.id).some((id) => first.some((f) => f.id === id))).toBe(false);
  });
});

describe('mergeQuests', () => {
  it('adds new quests and never overwrites status, notes or photos', () => {
    const mine = q({ id: 'kag-kurobuta', title: 'Old title', status: 'done', doneAt: 5, note: 'So good', photo: 'photos/1.jpg' });
    const user = q({ id: 'user-1', source: 'user', title: 'My shop' });
    const r = mergeQuests([mine, user], [{ id: 'kag-kurobuta', title: 'Kurobuta shabu-shabu', why: 'new why' }, { id: 'new', title: 'New one', category: 'food', city: 'beppu' }]);
    const k = r.quests.find((x) => x.id === 'kag-kurobuta')!;
    expect(k).toMatchObject({ title: 'Kurobuta shabu-shabu', why: 'new why', status: 'done', doneAt: 5, note: 'So good', photo: 'photos/1.jpg' });
    expect(r.quests.find((x) => x.id === 'user-1')).toEqual(user);
    expect(r.quests.find((x) => x.id === 'new')).toMatchObject({ status: 'open', source: 'seed', city: 'beppu' });
    expect(r).toMatchObject({ added: 1, updated: 1 });
  });
  it('is a no-op when merged twice', () => {
    const first = mergeQuests([], (seed as Seed).quests!, 1).quests;
    const again = mergeQuests(first, (seed as Seed).quests!, 2);
    expect(again).toMatchObject({ added: 0, updated: 0 });
    expect(first).toHaveLength((seed as Seed).quests!.length);
  });
});

describe('rhythm facts', () => {
  it('finds the last onsen and the last long hike', () => {
    const at = (d: number) => new Date(2026, 11, d, 15).getTime();
    const quests = [
      q({ id: 's', category: 'wildcard', title: 'A sento you found on the walk', status: 'done', doneAt: at(12) }),
      q({ id: 'o', category: 'onsen', title: 'Takegawara', status: 'done', doneAt: at(10) }),
      q({ id: 'h', category: 'nature', title: 'Kirishima ridge', duration: 'half-day', status: 'done', doneAt: at(19) }),
      q({ id: 'short', category: 'nature', title: 'Short walk', duration: '1h', status: 'done', doneAt: at(20) }),
    ];
    expect(lastDone(quests, isOnsen)).toBe('2026-12-12');
    expect(lastDone(quests, isLongHike)).toBe('2026-12-19');
    expect(ago('2026-12-12', '2026-12-15')).toBe('3 days ago');
    expect(ago('2026-12-14', '2026-12-15')).toBe('yesterday');
    expect(ago('2026-12-15', '2026-12-15')).toBe('today');
  });
});

describe('give me a day for another city', () => {
  it('plans the next visit, with its car days and date-bound quests', () => {
    const c = visitContext(trip, '2026-12-07', 'kirishima');
    expect(c).toEqual({ day: '2026-12-18', until: '2026-12-20', cities: ['kirishima'], carDay: true });
    expect(visitContext(trip, '2026-12-07', 'tokyo').day).toBe('2026-12-10');
    expect(visitContext(trip, '2026-12-15', 'kagoshima')).toMatchObject({ day: '2026-12-15', until: '2026-12-17', carDay: false });
    expect(visitContext(trip, '2026-12-20', 'tokyo')).toMatchObject({ day: '2027-01-07', until: '2027-01-10' });
    expect(visitContext(trip, '2026-12-07', 'niigata')).toMatchObject({ day: '2026-12-12', until: '2026-12-12' });
    const shonan = visitContext(trip, '2026-12-07', 'shonan');
    const quests = mergeQuests([], (seed as Seed).quests!, 0).quests;
    const shirasu = quests.find((q) => q.id === 'sho-shirasu')!;
    expect(fits(shirasu, shonan, { weather: 'dry', energy: 'high', time: 'full', who: 'risa' })).toBe(true);
    expect(fits(shirasu, { ...shonan, day: '2027-01-01', until: undefined }, { weather: 'dry', energy: 'high', time: 'full', who: 'risa' })).toBe(false);
  });
});

describe('solo or with Risa', () => {
  const ctx = { day: '2026-12-15', cities: ['kagoshima'], carDay: false };
  const a = (who: 'solo' | 'risa'): Answers => ({ weather: 'dry', energy: 'high', time: 'full', who });
  it('either always fits; solo and risa only their own answer', () => {
    expect(fits(q({ with: 'either' }), ctx, a('risa'))).toBe(true);
    expect(fits(q({}), ctx, a('solo'))).toBe(true);
    expect(fits(q({ with: 'solo' }), ctx, a('risa'))).toBe(false);
    expect(fits(q({ with: 'solo' }), ctx, a('solo'))).toBe(true);
    expect(fits(q({ with: 'risa' }), ctx, a('solo'))).toBe(false);
  });
  it('suggest never offers a solo quest for a day with Risa', () => {
    const quests = mergeQuests([], (seed as Seed).quests!, 0).quests;
    for (let i = 0; i < 30; i++) {
      for (const s of suggest(quests, ctx, a('risa'))) expect(s.with).not.toBe('solo');
      for (const s of suggest(quests, ctx, a('solo'))) expect(s.with).not.toBe('risa');
    }
  });
});

describe('photo quests along the way', () => {
  const dry: Answers = { weather: 'dry', energy: 'medium', time: '1h', who: 'solo' };
  const all = mergeQuests([], (seed as Seed).quests!).quests;

  it('never take a place among the main suggestions', () => {
    for (const city of ['tokyo', 'kagoshima', 'kirishima', 'miyazaki', 'beppu', 'yufuin', 'shonan', 'karuizawa']) {
      for (let i = 1; i <= 20; i++) {
        const r = suggest(all, { day: '2026-12-20', cities: [city], carDay: true }, dry, seeded(i));
        expect(r.filter((x) => x.category === 'photo')).toEqual([]);
      }
    }
    // Even when the city has nothing else.
    const onlyPhoto = [q({ id: 'p1', category: 'photo' }), q({ id: 'p2', category: 'photo' }), q({ id: 'w', city: 'any', category: 'wildcard' })];
    expect(suggest(onlyPhoto, { day: '2026-12-15', cities: ['kagoshima'], carDay: false }, dry, seeded()).map((x) => x.id)).toEqual(['w']);
  });

  it('come along as one or two open photo quests for the city that suit the day', () => {
    const ctx = { day: '2026-12-26', cities: ['beppu'], carDay: false };
    const r = onTheWay(all, ctx, dry);
    expect(r.length).toBe(2);
    expect(r.every((x) => x.category === 'photo' && x.city === 'beppu')).toBe(true);
    // Rain leaves out the dry-only ones; done ones never come.
    const wet = onTheWay(all, ctx, { ...dry, weather: 'rain' }, new Set(), 10);
    expect(wet.every((x) => x.weather !== 'dry')).toBe(true);
    const done = all.map((x) => (x.id === r[0].id ? { ...x, status: 'done' as const } : x));
    expect(onTheWay(done, ctx, dry).map((x) => x.id)).not.toContain(r[0].id);
  });

  it("today's keep-an-eye-out stays the same all day and changes over the days", () => {
    const ctx = (day: string) => ({ day, cities: ['tokyo'], carDay: false });
    const a = eyeOutFor(all, ctx('2026-12-11'))!;
    expect(a.category).toBe('photo');
    expect(a.city).toBe('tokyo');
    expect(eyeOutFor([...all].reverse(), ctx('2026-12-11'))!.id).toBe(a.id);
    expect(eyeOutFor(all, ctx('2026-12-11'))!.id).toBe(a.id);
    const days = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2027-01-08', '2027-01-09'];
    expect(new Set(days.map((d) => eyeOutFor(all, ctx(d))!.id)).size).toBeGreaterThan(1);
  });

  it('keep an eye out for nothing once the city has none left', () => {
    const doneAll = all.map((x) => (x.category === 'photo' && x.city === 'karuizawa' ? { ...x, status: 'done' as const } : x));
    expect(eyeOutFor(doneAll, { day: '2027-01-05', cities: ['karuizawa'], carDay: false })).toBeUndefined();
    // Car-only and date-bound ones only on their days.
    const kir = eyeOutFor(all.filter((x) => x.carOnly || x.city !== 'kirishima'), { day: '2026-12-19', cities: ['kirishima'], carDay: false });
    expect(kir).toBeUndefined();
  });
});

describe('seed v3', () => {
  it('merges over earlier data without touching statuses, notes, photos or your own "with"', () => {
    const v2: Quest[] = [
      q({ id: 'kag-kurobuta', title: 'Kurobuta', status: 'done', doneAt: 5, note: 'so good', photo: 'photos/a.jpg' }),
      q({ id: 'kag-shochu', title: 'Shochu', status: 'skipped' }),
      q({ id: 'kag-ramen', title: 'Ramen', with: 'risa', withSetByUser: true }),
      q({ id: 'tok-photo-signs', title: 'Signs', category: 'photo', status: 'done', doneAt: 7, photos: ['photos/s1.jpg', 'photos/s2.jpg'], note: 'Koenji' }),
      q({ id: 'my-1', title: 'Mine', source: 'user' }),
    ];
    const r = mergeQuests(v2, (seed as Seed).quests!, 9);
    const by = (id: string) => r.quests.find((x) => x.id === id)!;
    expect(by('kag-kurobuta')).toMatchObject({ status: 'done', doneAt: 5, note: 'so good', photo: 'photos/a.jpg', with: 'risa' });
    expect(by('kag-shochu')).toMatchObject({ status: 'skipped', with: 'solo' });
    expect(by('kag-ramen').with).toBe('risa'); // the seed says either, you said risa
    expect(by('tok-photo-signs')).toMatchObject({ status: 'done', doneAt: 7, photos: ['photos/s1.jpg', 'photos/s2.jpg'], note: 'Koenji' });
    expect(by('my-1').title).toBe('Mine');
    expect(by('kar-photo-tracks')).toMatchObject({ category: 'photo', status: 'open', with: 'either' });
    expect(r.quests.length).toBe(89 + 1);
    expect((seed as Seed).collections?.map((c) => c.id)).toEqual(expect.arrayContaining(['col-baths', 'col-sitspots', 'col-trails']));
  });
});
