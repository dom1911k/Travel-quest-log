import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type DayRecord } from './db';
import { addDays } from './trip';
import { doneDaysOf, dueDays, minutesOf, todoOn, type Todo, type TodoDay } from './todos';
import { useTrip } from './useToday';

export interface TodoRow {
  todo: Todo;
  state: TodoDay;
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
    const list = todos.filter((t) => !t.archived);
    const rows = list.map((todo) => ({ todo, state: todoOn(todo, day, doneDaysOf(todo.id, days), work) }));
    const mirror = list.map((t, i) => ({
      id: t.id,
      title: t.title,
      due: dueDays(t, day, doneDaysOf(t.id, days), work),
      done: rows[i].state.done,
      remindMin: minutesOf(t.remindAt),
    }));
    return { list, rows, mirror };
  }, [todos, days, trip, day]);
}
