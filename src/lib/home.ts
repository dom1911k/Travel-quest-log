import type { LogEntry } from './guard';
import { daysBetween, isOnsen, type Quest, type Trip } from './trip';

/** The first and last day of the itinerary, or undefined without one. */
export function tripSpan(trip: Trip): { from: string; to: string } | undefined {
  if (!trip.itinerary.length) return undefined;
  const from = trip.itinerary.map((s) => s.from).sort()[0];
  const to = trip.itinerary.map((s) => s.to).sort().at(-1)!;
  return { from, to };
}

/** The day the guard can be ended: the last itinerary day. */
export const tripLastDay = (trip: Trip) => tripSpan(trip)?.to;

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** "34 days in Japan", "27 quests done", …: the lines on the Back home screen. */
export function homeFacts(o: { trip: Trip; quests: Quest[]; photos: number; log: LogEntry[] }): string[] {
  const span = tripSpan(o.trip);
  const done = o.quests.filter((q) => q.status === 'done');
  const baths = done.filter(isOnsen).length;
  const inTrip = (day: string) => !span || (day >= span.from && day <= span.to);
  const sits = new Set(o.log.filter((e) => e.type === 'sit' && inTrip(e.day)).map((e) => e.day)).size;
  return [
    span ? `${n(daysBetween(span.from, span.to) + 1, 'day', 'days')} in Japan` : '',
    n(done.length, 'quest done', 'quests done'),
    n(o.photos, 'photo', 'photos'),
    n(baths, 'onsen or sento', 'onsen and sento visits'),
    n(sits, 'day with a sit', 'days with a sit'),
  ].filter(Boolean);
}

export type CheckId = 'screenzen' | 'book' | 'zip' | 'uninstall';
export type CheckState = Partial<Record<CheckId, 'done' | 'dismissed'>>;

export const CHECKLIST: { id: CheckId; title: string; text?: string }[] = [
  { id: 'screenzen', title: 'Turn ScreenZen back on' },
  { id: 'book', title: 'Make the trip book (PDF)' },
  { id: 'zip', title: 'Export the zip (photos and data)' },
  {
    id: 'uninstall',
    title: 'If you uninstall the app',
    text: "Its own copies go with it. The camera originals stay in Pictures/Japan Quest and the daily backups in Documents/Japan Quest.",
  },
];

/** The items still on the card: not dismissed. The card goes once every item is ticked or dismissed. */
export function openChecks(s: CheckState): typeof CHECKLIST {
  if (CHECKLIST.every((c) => s[c.id])) return [];
  return CHECKLIST.filter((c) => s[c.id] !== 'dismissed');
}
