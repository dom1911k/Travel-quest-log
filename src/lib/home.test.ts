import { describe, expect, it } from 'vitest';
import { homeFacts, openChecks, tripLastDay } from './home';
import type { LogEntry } from './guard';
import type { Quest, Trip } from './trip';

const trip: Trip = {
  itinerary: [
    { city: 'tokyo', from: '2026-12-09', to: '2026-12-12', label: 'Tokyo' },
    { city: 'kagoshima', from: '2026-12-12', to: '2026-12-18', label: 'Kagoshima' },
    { city: 'tokyo', from: '2027-01-05', to: '2027-01-11', label: 'Tokyo' },
  ],
  dayTrips: [],
  workdays: [],
  carDays: [],
};
const q = (id: string, status: Quest['status'], category: Quest['category'], title = id) => ({ id, title, status, category }) as Quest;
const sit = (day: string): LogEntry => ({ t: 0, day, tz: 'Asia/Tokyo', type: 'sit', method: 'auto' });

describe('Back home', () => {
  it('ends the trip on the last itinerary day', () => {
    expect(tripLastDay(trip)).toBe('2027-01-11');
    expect(tripLastDay({ ...trip, itinerary: [] })).toBeUndefined();
  });

  it('counts days, quests, photos, baths and days with a sit', () => {
    const quests = [q('a', 'done', 'food'), q('b', 'done', 'onsen'), q('c', 'done', 'other', 'Sento'), q('d', 'open', 'onsen'), q('e', 'dismissed', 'food')];
    // Two sits on one day count once; one before the trip doesn't count.
    const log = [sit('2026-12-10'), sit('2026-12-10'), sit('2026-12-11'), sit('2026-12-01'), { t: 0, day: '2026-12-11', tz: '', type: 'window', minutes: 15 } as LogEntry];
    expect(homeFacts({ trip, quests, photos: 1, log })).toEqual([
      '34 days in Japan',
      '3 quests done',
      '1 photo',
      '2 onsen and sento visits',
      '2 days with a sit',
    ]);
  });

  it('keeps ticked items on the checklist until every item is ticked or dismissed', () => {
    expect(openChecks({}).map((c) => c.id)).toEqual(['screenzen', 'book', 'zip', 'uninstall']);
    expect(openChecks({ screenzen: 'done', zip: 'dismissed' }).map((c) => c.id)).toEqual(['screenzen', 'book', 'uninstall']);
    expect(openChecks({ screenzen: 'done', zip: 'dismissed', book: 'done', uninstall: 'dismissed' })).toEqual([]);
  });
});
