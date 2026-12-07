import type { LogEntry } from './guard';
import { addDays, dayKey, isOnsen, type Quest } from './trip';

// ---- Trip log ----

export type LogItem = { kind: 'quest'; t: number; quest: Quest } | { kind: 'journal'; photo: string };

export interface LogDay {
  day: string;
  items: LogItem[];
}

/** Finished quests and journal-page photos, newest day first; within a day, quests in order then the journal page. */
export function tripLog(quests: Quest[], days: { day: string; journalPhoto?: string }[]): LogDay[] {
  const byDay = new Map<string, LogItem[]>();
  const at = (d: string) => byDay.get(d) ?? (byDay.set(d, []), byDay.get(d)!);
  for (const q of quests) if (q.status === 'done' && q.doneAt) at(dayKey(q.doneAt)).push({ kind: 'quest', t: q.doneAt, quest: q });
  for (const d of days) if (d.journalPhoto) at(d.day).push({ kind: 'journal', photo: d.journalPhoto });
  return [...byDay.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([day, items]) => ({
      day,
      items: items.sort((a, b) => (a.kind === 'journal' ? 1 : b.kind === 'journal' ? -1 : a.t - b.t)),
    }));
}

// ---- Weekly review ----

/** Monday of the week that `day` is in (weeks run Monday to Sunday). */
export function weekStart(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // Monday = 0
  return addDays(day, -dow);
}

export interface Review {
  from: string;
  to: string;
  daysSat: number;
  windows: number;
  passes: { day: string; app: string; reason: string; waitMs: number }[];
  passesCancelled: number;
  questsDone: Quest[];
  onsen: number;
}

/** Read-only counts for the week starting `from` (a Monday). No scores. */
export function review(from: string, log: LogEntry[], quests: Quest[]): Review {
  const to = addDays(from, 6);
  const inWeek = (d: string) => d >= from && d <= to;
  const entries = log.filter((e) => inWeek(e.day));
  const done = quests
    .filter((q) => q.status === 'done' && q.doneAt && inWeek(dayKey(q.doneAt)))
    .sort((a, b) => (a.doneAt ?? 0) - (b.doneAt ?? 0));
  const passes = entries.flatMap((e) =>
    e.type === 'pass' && e.outcome === 'granted' ? [{ day: e.day, app: e.app, reason: e.reason, waitMs: e.waitMs }] : [],
  );
  return {
    from,
    to,
    daysSat: new Set(entries.filter((e) => e.type === 'sit').map((e) => e.day)).size,
    windows: entries.filter((e) => e.type === 'window').length,
    passes,
    passesCancelled: entries.filter((e) => e.type === 'pass' && e.outcome === 'cancelled').length,
    questsDone: done,
    onsen: done.filter(isOnsen).length,
  };
}

// ---- Omiyage ----

export type OmiyageKind = 'tea' | 'stationery' | 'incense' | 'snacks' | 'other';
export const OMIYAGE_KINDS: { id: OmiyageKind; label: string }[] = [
  { id: 'tea', label: 'Tea' },
  { id: 'stationery', label: 'Stationery' },
  { id: 'incense', label: 'Incense' },
  { id: 'snacks', label: 'Snacks' },
  { id: 'other', label: 'Other' },
];

export interface Omiyage {
  id: string;
  person: string;
  idea: string;
  kind: OmiyageKind;
  city?: string;
  /** Yen. */
  cost?: number;
  bought: boolean;
  /** "Bought at…" */
  questId?: string;
  addedAt: number;
  boughtAt?: number;
}

export function omiyageTotals(list: Omiyage[]): { spent: number; planned: number; bought: number; open: number } {
  let spent = 0;
  let planned = 0;
  for (const o of list) {
    if (o.bought) spent += o.cost ?? 0;
    else planned += o.cost ?? 0;
  }
  const bought = list.filter((o) => o.bought).length;
  return { spent, planned, bought, open: list.length - bought };
}

export const yen = (n: number) => `¥${Math.round(n).toLocaleString('en-US')}`;
