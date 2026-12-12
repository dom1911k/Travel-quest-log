import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type DayRecord } from './db';
import { addDays } from './trip';
import { doneDaysOf, dueDays, migrateTodo, minutesOf, todoOn, withTick, type Ticks, type Todo, type TodoDay } from './todos';
import { useTrip } from './useToday';

export interface TodoRow {
  todo: Todo;
  state: TodoDay;
  /** Its ticks (day → when), for the editor's preview. */
  ticks: Ticks;
  /** When it'd be due next if ticked today (for "Ticked. Next: Tue 15"). */
  nextIfTicked?: string;
}

export interface Todos {
  /** Not archived, in your order. */
  list: Todo[];
  /** Each with how it stands today. */
  rows: TodoRow[];
  /** For the native side: due days from today and today's tick, per to-do. */
  mirror: { id: string; title: string; due: string[]; done: boolean; remindMin?: number }[];
}

/** The to-dos on `day`, live. Undefined while loading. */
export function useTodos(day: string | undefined): Todos | undefined {
  const { trip } = useTrip();
  const todos = useLiveQuery(() => db.todos.orderBy('order').toArray(), []);
  // Enough days back to replay any rhythm (rhythms are at most 60 days).
  const days = useLiveQuery(
    () => (day ? db.days.where('day').between(addDays(day, -130), day, true, true).toArray() : Promise.resolve([] as DayRecord[])),
    [day],
  );
  return useMemo(() => {
    if (!todos || !days || !trip || !day) return undefined;
    const work = new Set(trip.workdays);
    // Read through the round 7 mapping too, in case the one-time update hasn't run yet.
    const list = todos.filter((t) => !t.archived).map((t) => migrateTodo(t));
    const now = Date.now();
    const rows = list.map((todo): TodoRow => {
      const ticks = doneDaysOf(todo.id, days);
      return { todo, ticks, state: todoOn(todo, day, ticks, work), nextIfTicked: todoOn(todo, day, withTick(ticks, day, now), work).next };
    });
    const mirror = list.map((t, i) => ({
      id: t.id,
      title: t.title,
      due: dueDays(t, day, rows[i].ticks, work),
      done: rows[i].state.done,
      remindMin: minutesOf(t.remindAt),
    }));
    return { list, rows, mirror };
  }, [todos, days, trip, day]);
}
