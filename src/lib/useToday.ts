import { useEffect, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getMeta } from './db';
import { addDays, dayInfo, dayKey, type DayInfo, type Trip } from './trip';

/** The guard day, kept current across 04:00 and when the app comes back. */
export function useDayKey(): string {
  const [day, setDay] = useState(dayKey());
  useEffect(() => {
    const tick = () => setDay(dayKey());
    const id = setInterval(tick, 60_000);
    const sub = CapApp.addListener('resume', tick);
    return () => {
      clearInterval(id);
      void sub.then((s) => s.remove());
    };
  }, []);
  return day;
}

export function useTrip(): { trip?: Trip; override?: string | null } {
  const trip = useLiveQuery(() => getMeta<Trip | undefined>('trip', undefined), []);
  const override = useLiveQuery(() => getMeta<string | null>('cityOverride', null), []);
  return { trip, override };
}

/** Today and tomorrow at a glance, plus the day records. Undefined while loading. */
export function useToday(): { today: DayInfo; tomorrow: DayInfo } | undefined {
  const day = useDayKey();
  const { trip, override } = useTrip();
  if (!trip || override === undefined) return undefined;
  return { today: dayInfo(trip, day, override), tomorrow: dayInfo(trip, addDays(day, 1), override) };
}

export const useDayRecord = (day: string) => useLiveQuery(() => db.days.get(day), [day]);
export const useQuest = (id?: string) => useLiveQuery(() => (id ? db.quests.get(id) : undefined), [id]);
export const useQuests = () => useLiveQuery(() => db.quests.toArray(), []);
