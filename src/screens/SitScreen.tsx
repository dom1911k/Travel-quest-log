import { useEffect, useState } from 'react';
import { BellRing, Footprints, Smartphone } from 'lucide-react';
import type { Nav } from '../App';
import { Button, Card, Screen } from '../components/ui';
import { Guard } from '../lib/guard';
import { countdown } from '../lib/format';
import { useGuardState, useTick } from '../lib/useGuardState';
import { ask } from '../components/Confirm';

const LENGTHS = [15, 20, 30];
const MIN_WHERE = 8;

export function SitScreen({ nav }: { nav: Nav }) {
  const { state, setState, refresh } = useGuardState();
  const [length, setLength] = useState(20);
  const [where, setWhere] = useState('');
  const [busy, setBusy] = useState(false);
  const timer = state?.timer;
  const now = useTick(!!timer?.running);
  const left = timer?.running ? timer.endsAt - now : 0;

  useEffect(() => {
    if (timer?.running && left <= -1500) void refresh();
  }, [timer?.running, left, refresh]);

  const start = async () => {
    setBusy(true);
    try {
      const t = await Guard.startTimer({ minutes: length });
      setState((s) => (s ? { ...s, timer: t } : s));
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    const ok = await ask({
      title: 'End the timer early?',
      text: 'An unfinished timer doesn’t count as today’s sit.',
      action: 'End it',
      danger: true,
      cancel: 'Keep sitting',
    });
    if (!ok) return;
    await Guard.stopTimer();
    setTimeout(() => void refresh(), 300);
  };

  const logManual = async () => {
    setBusy(true);
    try {
      const r = await Guard.confirmSit({ where });
      setState(r);
      if (r.ok) setWhere('');
    } finally {
      setBusy(false);
    }
  };

  const sit = state?.sit;
  const got = sit ? Math.floor(sit.autoMs / 60_000) : 0;
  const need = sit ? Math.round(sit.thresholdMs / 60_000) : 15;

  return (
    <Screen title="A sit" subtitle="Any one of these counts for today." onBack={nav.back}>
      {sit?.sat && (
        <Card className="border-matcha/40">
          <p className="text-[16px] font-semibold text-matcha">Done for today</p>
          <p className="mt-0.5 text-[15px] text-ink-soft">{sit.detail}</p>
        </Card>
      )}

      <Card>
        <div className="flex items-start gap-3">
          <Smartphone size={22} className="mt-0.5 text-indigo" />
          <div className="flex-1">
            <h3 className="text-[17px]">Your meditation app</h3>
            <p className="mt-0.5 text-[15px] text-ink-soft">
              Insight Timer counts on its own, screen locked or not. {need} minutes in total today is enough.
            </p>
            <p className="mt-2 text-[15px] font-semibold">{got} of {need} min so far</p>
          </div>
        </div>
      </Card>

      <Card>
        <div className="flex items-start gap-3">
          <BellRing size={22} className="mt-0.5 text-indigo" />
          <div className="flex-1">
            <h3 className="text-[17px]">In-app timer</h3>
            {timer?.running ? (
              <>
                <p className="mt-3 font-display text-[52px] leading-none tabular-nums text-indigo">{countdown(left)}</p>
                <p className="mt-2 text-[15px] text-ink-soft">A bell rings at the end. The phone can sleep.</p>
                <Button kind="quiet" className="-ml-4 mt-2" onClick={() => void stop()}>
                  End early
                </Button>
              </>
            ) : (
              <>
                <p className="mt-0.5 text-[15px] text-ink-soft">A bell at the start and the end. It keeps going with the screen off.</p>
                <div className="mt-3 flex gap-2">
                  {LENGTHS.map((m) => (
                    <button
                      key={m}
                      onClick={() => setLength(m)}
                      className={`min-h-12 flex-1 rounded-xl border text-[15px] font-semibold ${
                        length === m ? 'border-indigo bg-indigo-soft text-indigo' : 'border-line text-ink-soft'
                      }`}
                    >
                      {m} min
                    </button>
                  ))}
                </div>
                <Button className="mt-3 w-full" disabled={busy} onClick={() => void start()}>
                  Start {length} minutes
                </Button>
              </>
            )}
          </div>
        </div>
      </Card>

      <Card>
        <div className="flex items-start gap-3">
          <Footprints size={22} className="mt-0.5 text-indigo" />
          <div className="flex-1">
            <h3 className="text-[17px]">Sat without the phone</h3>
            <p className="mt-0.5 text-[15px] text-ink-soft">At a temple, in the park, on the ferry. Say where; it goes in the log.</p>
            <textarea
              value={where}
              onChange={(e) => setWhere(e.target.value)}
              rows={2}
              placeholder="e.g. Nanzen-ji garden, 20 min"
              className="mt-3 w-full rounded-xl border border-line bg-white px-3 py-2 text-[16px] outline-none placeholder:text-ink-faint focus:border-indigo/50"
            />
            <Button
              kind="outline"
              className="mt-2 w-full"
              disabled={busy || where.trim().length < MIN_WHERE}
              onClick={() => void logManual()}
            >
              Log my sit
            </Button>
            {where.trim().length > 0 && where.trim().length < MIN_WHERE && (
              <p className="mt-1 text-[13px] text-ink-faint">A few more words, please ({MIN_WHERE} characters at least).</p>
            )}
          </div>
        </div>
      </Card>
    </Screen>
  );
}
