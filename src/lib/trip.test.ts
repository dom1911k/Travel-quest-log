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
  normalizeQuest,
  eyeOutFor,
  onTheWay,
  stayOn,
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
    expect(fits(q({ status: 'dismissed' }), ctx, dry)).toBe(false);
    expect(fits(q({ status: 'done' }), ctx, dry)).toBe(false);
  });
});

describe('mergeQuests', () => {
  it('adds new quests and never overwrites status, notes or photos', () => {
    const mine = q({ id: 'kag-kurobuta', title: 'Old title', status: 'done', doneAt: 5, note: 'So good', photo: 'photos/1.jpg' });
    const user = q({ id: 'user-1', source: 'mine', title: 'My shop' });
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
});

describe('photo quests along the way', () => {
  const dry: Answers = { weather: 'dry', energy: 'medium', time: '1h', who: 'solo' };
  const all = mergeQuests([], (seed as Seed).quests!).quests;

  it('come along as one open photo quest for the city that suits the day', () => {
    const ctx = { day: '2026-12-26', cities: ['beppu'], carDay: false };
    const r = onTheWay(all, ctx, dry, new Set(), 2);
    expect(onTheWay(all, ctx, dry)).toHaveLength(1);
    expect(r.length).toBe(2);
    expect(r.every((x) => x.category === 'photo' && x.city === 'beppu')).toBe(true);
    // Rain leaves out the dry-only ones; done ones never come.
    const wet = onTheWay(all, ctx, { ...dry, weather: 'rain' }, new Set(), 10);
    expect(wet.every((x) => x.weather !== 'dry')).toBe(true);
    const done = all.map((x) => (x.id === r[0].id ? { ...x, status: 'done' as const } : x));
    expect(onTheWay(done, ctx, dry, new Set(), 2).map((x) => x.id)).not.toContain(r[0].id);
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
      q({ id: 'kag-shochu', title: 'Shochu', status: 'dismissed' }),
      q({ id: 'kag-ramen', title: 'Ramen', with: 'risa', withSetByUser: true }),
      q({ id: 'tok-photo-signs', title: 'Signs', category: 'photo', status: 'done', doneAt: 7, photos: ['photos/s1.jpg', 'photos/s2.jpg'], note: 'Koenji' }),
      q({ id: 'my-1', title: 'Mine', source: 'mine' }),
    ];
    const r = mergeQuests(v2, (seed as Seed).quests!, 9);
    const by = (id: string) => r.quests.find((x) => x.id === id)!;
    expect(by('kag-kurobuta')).toMatchObject({ status: 'done', doneAt: 5, note: 'so good', photo: 'photos/a.jpg', with: 'risa' });
    expect(by('kag-shochu')).toMatchObject({ status: 'dismissed', with: 'solo' });
    expect(by('kag-ramen').with).toBe('risa'); // the seed says either, you said risa
    expect(by('tok-photo-signs')).toMatchObject({ status: 'done', doneAt: 7, photos: ['photos/s1.jpg', 'photos/s2.jpg'], note: 'Koenji' });
    expect(by('my-1').title).toBe('Mine');
    expect(by('kar-photo-tracks')).toMatchObject({ category: 'photo', status: 'open', with: 'either' });
    expect(r.quests.length).toBe(89 + 1);
    expect((seed as Seed).collections?.map((c) => c.id)).toEqual(expect.arrayContaining(['col-baths', 'col-sitspots', 'col-trails']));
  });
});

describe('round 4 quest names', () => {
  it('turns your old quests into "mine" and "skipped" into dismissed', () => {
    expect(normalizeQuest({ id: 'a', source: 'user', status: 'skipped' })).toEqual({ id: 'a', source: 'mine', status: 'dismissed' });
    const seedQuest = { id: 'b', source: 'seed', status: 'open' };
    expect(normalizeQuest(seedQuest)).toBe(seedQuest);
  });
});
