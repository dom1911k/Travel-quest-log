import { useEffect, useState } from 'react';
import type { Nav } from '../App';
import { Card, Screen } from '../components/ui';
import { Guard, type LogEntry } from '../lib/guard';
import { clock, countdown } from '../lib/format';
import { lockLabel } from '../lib/lock';

const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

export function describeEntry(e: LogEntry): { title: string; detail?: string } {
  switch (e.type) {
    case 'sit':
      if (e.method === 'auto') return { title: 'Sit', detail: `${e.app}, ${e.minutes} min` };
      if (e.method === 'timer') return { title: 'Sit', detail: `In-app timer, ${e.minutes} min` };
      return { title: 'Sit without the phone', detail: e.where };
    case 'window':
      return { title: `Evening window, ${e.minutes} min` };
    case 'pass':
      return e.outcome === 'granted'
        ? { title: `Emergency pass: ${e.app}`, detail: `Waited ${countdown(e.waitMs)}. “${e.reason}”` }
        : { title: `Pass cancelled: ${e.app}`, detail: `Left after ${countdown(e.waitedMs ?? 0)} of ${countdown(e.waitMs)}. “${e.reason}”` };
    case 'timer_stopped':
      return { title: 'Timer ended early', detail: `${Math.floor(e.sat_ms / 60_000)} of ${e.minutes} min` };
    case 'protection':
      if (e.what === 'locked' || e.what === 'lock_extended')
        return {
          title: `${e.what === 'locked' ? 'Rules locked' : 'Lock extended'} until ${e.until ? lockLabel(e.until) : '?'}`,
          detail: e.cancelled ? `${e.cancelled} waiting change${e.cancelled === 1 ? '' : 's'} cancelled` : undefined,
        };
      return {
        title: { release_started: 'Release started (24 hours)', released: 'Guard released', armed: 'Guarding again', trip_ended: 'Guard ended after the trip', restarted: 'Guard restarted' }[e.what] ?? e.what,
      };
    default:
      return { title: (e as { type: string }).type };
  }
}

export function GuardLogScreen({ nav }: { nav: Nav }) {
  const [entries, setEntries] = useState<LogEntry[] | null>(null);

  useEffect(() => {
    void Guard.getLog().then((r) => setEntries(r.entries));
  }, []);

  const days: { day: string; items: LogEntry[] }[] = [];
  for (const e of entries ?? []) {
    const last = days[days.length - 1];
    if (last?.day === e.day) last.items.push(e);
    else days.push({ day: e.day, items: [e] });
  }

  return (
    <Screen title="Guard log" subtitle="Sits, evening windows and emergency passes, newest first." onBack={nav.back}>
      {entries && entries.length === 0 && (
        <Card>
          <p className="text-[15px] text-ink-soft">Quiet so far. Your first sit will be the first line here.</p>
        </Card>
      )}
      {days.map(({ day, items }) => (
        <Card key={day}>
          <h3 className="text-[16px]">{DAY.format(new Date(`${day}T12:00:00`))}</h3>
          <ul className="mt-2 space-y-2">
            {items.map((e, i) => {
              const { title, detail } = describeEntry(e);
              return (
                <li key={i} className="flex gap-3 text-[15px] leading-snug">
                  <span className="w-12 shrink-0 tabular-nums text-ink-faint">{clock(e.t, false)}</span>
                  <span className="min-w-0 flex-1">
                    <span className={`block font-semibold ${e.type === 'pass' ? 'text-ink' : e.type === 'sit' ? 'text-matcha' : 'text-indigo'}`}>
                      {title}
                    </span>
                    {detail && <span className="block break-words text-ink-soft">{detail}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      ))}
    </Screen>
  );
}
