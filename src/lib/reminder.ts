import { useEffect } from 'react';
import { Guard } from './guard';
import { useDayRecord, useToday, useTrip } from './useToday';

/**
 * Keeps the native side told what's done today, so the evening reminder (posted by an alarm,
 * with the app closed) can leave out what's done and stay silent when everything is.
 */
export function useReminderMirror() {
  const t = useToday();
  const { trip } = useTrip();
  const rec = useDayRecord(t?.today.day ?? '');
  const tomorrowRec = useDayRecord(t?.tomorrow.day ?? '');
  const it = trip?.itinerary ?? [];
  const state = t && trip
    ? {
        day: t.today.day,
        journal: !!rec?.journal,
        picked: !!tomorrowRec?.questId,
        photos: 0,
        starred: false,
        tripStart: it[0]?.from ?? '',
        tripEnd: it[it.length - 1]?.to ?? '',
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
