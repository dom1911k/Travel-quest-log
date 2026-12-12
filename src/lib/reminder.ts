import { useEffect } from 'react';
import { Guard } from './guard';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { useDayRecord, useToday, useTrip } from './useToday';
import { useTodos } from './useTodos';

/**
 * Keeps the native side told what's done today, so the evening reminder (posted by an alarm,
 * with the app closed) can leave out what's done and stay silent when everything is. The
 * to-dos come with their due days, so their own reminders can be set from the native side
 * (at boot, after a time zone change) without the app.
 */
export function useReminderMirror() {
  const t = useToday();
  const { trip } = useTrip();
  const rec = useDayRecord(t?.today.day ?? '');
  const todos = useTodos(t?.today.day);
  const tomorrowRec = useDayRecord(t?.tomorrow.day ?? '');
  const it = trip?.itinerary ?? [];
  const day = t?.today.day ?? '';
  // Photos from today, however they were taken.
  const photos = useLiveQuery(() => (day ? db.photos.where('day').equals(day).count() : 0), [day]);
  const state = t && trip && todos
    ? {
        day: t.today.day,
        picked: !!tomorrowRec?.questId,
        photos: photos ?? 0,
        starred: !!rec?.cover,
        tripStart: it[0]?.from ?? '',
        tripEnd: it[it.length - 1]?.to ?? '',
        workdays: trip.workdays,
        todos: todos.mirror,
      }
    : null;
  const key = JSON.stringify(state);
  useEffect(() => {
    if (state) void Guard.setReminderState(state).catch(() => undefined);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Scrolls to an element once it exists (Today may still be loading after a cold start). */
export function scrollToWhenReady(id: string, tries = 20) {
  const el = document.getElementById(id);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  if (tries > 0) setTimeout(() => scrollToWhenReady(id, tries - 1), 150);
}
