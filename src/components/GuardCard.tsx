import { useEffect } from 'react';
import { MoonStar, TriangleAlert } from 'lucide-react';
import type { Nav } from '../App';
import { LockedLine } from './Lock';
import { Button, Card } from './ui';
import { Guard, type GuardState } from '../lib/guard';
import { clock, countdown } from '../lib/format';

/** The evening window, plus a warning when the guard is off. */
export function WindowCard({ state, setState, refresh, now, nav, health }: {
  state: GuardState | null;
  /** Guard health: one calm line when something required has been missing for over an hour. */
  health?: string | null;
  setState: (s: GuardState) => void;
  refresh: () => Promise<void>;
  now: number;
  nav: Nav;
}) {
  // When a countdown runs out, ask the native side what's true now.
  const windowLeft = state?.window.state === 'ACTIVE' ? state.window.endsAt - now : null;
  const timerLeft = state?.timer.running ? state.timer.endsAt - now : null;
  const expired = (windowLeft !== null && windowLeft <= 0) || (timerLeft !== null && timerLeft <= -1500);
  useEffect(() => {
    if (expired) void refresh();
  }, [expired, refresh]);

  if (!state) return null;
  const w = state.window;
  const opens = clock(w.opensAt, false);

  return (
    <Card className="space-y-3">
      {!state.guardOn && (
        <button onClick={() => nav.open('setup')} className="flex w-full items-start gap-2 rounded-xl bg-washi p-3 text-left text-[14px] text-ink-soft">
          <TriangleAlert size={18} className="mt-0.5 shrink-0 text-ink-faint" />
          The guard is off: Accessibility isn't on, so nothing is blocked. Tap to set it up.
        </button>
      )}
      {health && (
        <button onClick={() => nav.open('guardHealth')} className="flex w-full items-start gap-2.5 text-left text-[14px] text-ink-soft active:opacity-70">
          <span className="mt-[7px] h-2 w-2 shrink-0 rounded-full bg-kin" />
          <span>{health} Guard health shows how to fix it.</span>
        </button>
      )}
      <div className="flex items-start gap-3">
        <MoonStar size={24} className={w.state === 'ACTIVE' || w.state === 'AVAILABLE' ? 'text-indigo' : 'text-ink-faint'} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[17px]">Evening {w.minutes} minutes</h3>
            {windowLeft !== null && <span className="text-[15px] font-semibold tabular-nums text-indigo">{countdown(windowLeft)}</span>}
          </div>
          <p className="mt-0.5 text-[15px] text-ink-soft">
            {
              {
                NEEDS_SIT: `Opens after today's sit, from ${opens}.`,
                TOO_EARLY: `Opens at ${opens}.`,
                AVAILABLE: 'Ready when you are. It runs from the moment you start it.',
                ACTIVE: 'Running. Blocked apps are open until it ends.',
                USED: 'Used today. A new day starts at 04:00.',
                TOO_LATE: `The window closes for starting at ${clock(w.latestAt, false)}. Tomorrow evening it's back.`,
                STRICT: 'This is the strict device: no evening window here.',
              }[w.state]
            }
          </p>
          {w.state === 'AVAILABLE' && (
            <Button className="mt-3 w-full" onClick={() => void Guard.startWindow().then(setState)}>
              Start my {w.minutes} minutes
            </Button>
          )}
          {state.lockUntil > 0 && <LockedLine until={state.lockUntil} what="Rules" className="mt-2" />}
        </div>
      </div>
    </Card>
  );
}
