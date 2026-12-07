import { useEffect } from 'react';
import { Flower2, MoonStar, TriangleAlert } from 'lucide-react';
import type { Nav } from '../App';
import { Button, Card } from './ui';
import { Guard } from '../lib/guard';
import { clock, countdown } from '../lib/format';
import { useGuardState, useTick } from '../lib/useGuardState';

/** Today's sit and the evening window, at a glance. */
export function GuardCard({ nav }: { nav: Nav }) {
  const { state, setState, refresh } = useGuardState();
  const live = !!state && (state.window.state === 'ACTIVE' || state.timer.running);
  const now = useTick(live);

  // When a countdown runs out, ask the native side what's true now.
  const windowLeft = state?.window.state === 'ACTIVE' ? state.window.endsAt - now : null;
  const timerLeft = state?.timer.running ? state.timer.endsAt - now : null;
  const expired = (windowLeft !== null && windowLeft <= 0) || (timerLeft !== null && timerLeft <= -1500);
  useEffect(() => {
    if (expired) void refresh();
  }, [expired, refresh]);

  if (!state) {
    return (
      <Card>
        <p className="text-[15px] text-ink-soft">Checking today's sit…</p>
      </Card>
    );
  }

  const { sit, window: w, timer } = state;
  const opens = clock(w.opensAt, false);
  const got = Math.floor(sit.autoMs / 60_000);
  const need = Math.round(sit.thresholdMs / 60_000);

  const startWindow = async () => setState(await Guard.startWindow());

  return (
    <Card className="space-y-4">
      {!state.guardOn && (
        <button onClick={() => nav.open('setup')} className="flex w-full items-start gap-2 rounded-xl bg-washi p-3 text-left text-[14px] text-ink-soft">
          <TriangleAlert size={18} className="mt-0.5 shrink-0 text-ink-faint" />
          The guard is off: Accessibility isn't on, so nothing is blocked. Tap to set it up.
        </button>
      )}

      <div className="flex items-start gap-3">
        <Flower2 size={24} className={sit.sat ? 'text-matcha' : 'text-ink-faint'} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[17px]">Today's sit</h3>
            <span className={`text-[14px] font-semibold ${sit.sat ? 'text-matcha' : 'text-ink-faint'}`}>
              {sit.sat ? 'Done' : `${got} of ${need} min`}
            </span>
          </div>
          <p className="mt-0.5 text-[15px] text-ink-soft">
            {sit.sat
              ? sit.detail
              : timer.running && timerLeft !== null
                ? `In-app timer: ${countdown(timerLeft)} left.`
                : 'Your meditation app counts on its own. Or use the timer, or sit without the phone.'}
          </p>
          {!sit.sat && (
            <Button kind={timer.running ? 'outline' : 'primary'} className="mt-3 w-full" onClick={() => nav.open('sit')}>
              {timer.running ? 'Open the timer' : 'Start a sit'}
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-start gap-3 border-t border-line pt-4">
        <MoonStar size={24} className={w.state === 'ACTIVE' || w.state === 'AVAILABLE' ? 'text-indigo' : 'text-ink-faint'} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[17px]">Evening {w.minutes} minutes</h3>
            {w.state === 'ACTIVE' && windowLeft !== null && (
              <span className="text-[15px] font-semibold tabular-nums text-indigo">{countdown(windowLeft)}</span>
            )}
          </div>
          <p className="mt-0.5 text-[15px] text-ink-soft">
            {
              {
                NEEDS_SIT: `Opens after today's sit, from ${opens}.`,
                TOO_EARLY: `Opens at ${opens}.`,
                AVAILABLE: 'Ready when you are. It runs from the moment you start it.',
                ACTIVE: 'Running. Blocked apps are open until it ends.',
                USED: 'Used today. A new day starts at 04:00.',
              }[w.state]
            }
          </p>
          {w.state === 'AVAILABLE' && (
            <Button className="mt-3 w-full" onClick={() => void startWindow()}>
              Start my {w.minutes} minutes
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
