import { useEffect, useState } from 'react';
import { AppWindow, Plus, X } from 'lucide-react';
import type { Nav } from '../App';
import { DelayedNotice, PendingList } from '../components/PendingList';
import { Button, Card, Screen, Skeleton } from '../components/ui';
import { Sheet } from '../components/Sheet';
import { AppPicker } from '../components/AppPicker';
import { Guard, type InstalledApp, type InsteadItem, type PendingChange, type Profile, type RulesState } from '../lib/guard';
import { hhmm, parseHhmm } from '../lib/format';
import { guardMinute, tripDate, windowValid } from '../lib/pending';
import { LockCard, LockedLine } from '../components/Lock';
import { lockLabel } from '../lib/lock';
import { useAppLabels, useRules } from '../lib/useRules';
import { ask } from '../components/Confirm';

const THRESHOLDS = [10, 15, 20, 30];
/** Asked before switching a protected guard to the strict profile. */
export const askStrict = () =>
  ask({
    title: 'Switch to strict?',
    text: 'On this device, strict mode takes away the evening window and the emergency pass right now. Going back to the phone profile takes 24 hours.',
    action: 'Switch to strict',
  });
const LENGTHS = [10, 15, 20, 30];

interface Draft {
  windowMinutes: number;
  sitThresholdMin: number;
  profile: Profile;
  instead: InsteadItem[];
}

export function GuardSettingsScreen({ nav }: { nav: Nav }) {
  const { r, setR } = useRules();
  const [s, setS] = useState<Draft | null>(null);
  const [start, setStart] = useState('18:00');
  const [latest, setLatest] = useState('22:30');
  const [linking, setLinking] = useState<number | null>(null);
  const labels = useAppLabels();
  const [item, setItem] = useState('');
  const [dirty, setDirty] = useState(false);
  const [delayed, setDelayed] = useState<PendingChange[]>();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!r || dirty) return;
    setS({ windowMinutes: r.rules.windowMinutes, sitThresholdMin: r.rules.sitThresholdMin, profile: r.rules.profile, instead: r.instead });
    setStart(hhmm(r.rules.eveningStartMin));
    setLatest(hhmm(r.rules.windowLatestStartMin));
  }, [r, dirty]);

  if (!s || !r) return <Screen title="Guard rules" onBack={nav.back}><Skeleton /></Screen>;

  const change = (patch: Partial<Draft>) => {
    setS({ ...s, ...patch });
    setDirty(true);
  };

  const addItem = () => {
    const v = item.trim();
    if (!v) return;
    change({ instead: [...s.instead, { text: v }] });
    setItem('');
  };

  const startMin = parseHhmm(start);
  const latestMin = parseHhmm(latest);
  // While locked only stricter values can be chosen.
  const lockUntil = r.lockUntil;
  const locked = lockUntil > 0;
  const cur = r.current;
  const earlierStart = locked && startMin !== null && guardMinute(startMin) < guardMinute(cur.eveningStartMin);
  const laterLatest = locked && latestMin !== null && guardMinute(latestMin) > guardMinute(cur.windowLatestStartMin);
  const windowOk = startMin === null || latestMin === null || s.profile === 'strict' || windowValid(startMin, latestMin);
  // Apps the guard blocks (now or once the wait is over) can't be linked.
  const blocked = new Set([...r.current.blocked, ...r.rules.blocked]);
  const hide = (a: InstalledApp) => blocked.has(a.pkg) || (s.profile === 'strict' && a.browser);
  const link = (i: number, pkg?: string) => change({ instead: s.instead.map((x, j) => (j === i ? { text: x.text, pkg } : x)) });

  const save = async () => {
    if (startMin === null || latestMin === null) return;
    if (s.profile === 'strict' && r.current.profile !== 'strict' && r.protected && !(await askStrict())) return;
    if (!windowOk || earlierStart || laterLatest) return;
    setError(null);
    let res;
    try {
      await Guard.setInstead({ instead: s.instead });
      res = await Guard.setRules({
        eveningStartMin: startMin,
        windowMinutes: s.windowMinutes,
        windowLatestStartMin: latestMin,
        sitThresholdMin: s.sitThresholdMin,
        profile: s.profile,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    setR(res);
    setDirty(false);
    if (res.delayed?.length) setDelayed(res.delayed);
    else nav.back();
  };

  const strict = s.profile === 'strict';
  const chip = (on: boolean) =>
    `min-h-12 flex-1 rounded-xl border text-[15px] font-semibold ${on ? 'border-indigo bg-indigo-soft text-indigo' : 'border-line text-ink-soft'}`;

  return (
    <Screen
      title="Guard rules"
      subtitle={
        locked
          ? `Stricter changes apply at once. Looser ones are locked until ${lockLabel(lockUntil)}.`
          : r.protected
            ? 'Stricter changes apply at once. Looser ones (earlier, later, longer, lower, back to the phone profile) wait 24 hours.'
            : undefined
      }
      onBack={nav.back}
    >
      <DelayedNotice delayed={delayed} />
      <PendingList r={r} setR={setR} kinds={['EVENING_START', 'WINDOW_MINUTES', 'LATEST_START', 'SIT_THRESHOLD', 'PROFILE', 'TRIP_END']} />
      <LockCard r={r} setR={setR} />

      <Card>
        <h3 className="text-[17px]">This device</h3>
        <p className="mt-0.5 text-[15px] text-ink-soft">
          {strict
            ? 'Strict: every browser and every blocked app stays closed. No evening window, no emergency pass.'
            : 'Phone: one evening window after the sit, and the emergency pass for real needs.'}
        </p>
        <div className="mt-3 flex gap-2">
          <button
            onClick={() => change({ profile: 'phone' })}
            disabled={locked && cur.profile === 'strict'}
            className={`${chip(!strict)} disabled:opacity-40`}
          >
            Phone
          </button>
          <button onClick={() => change({ profile: 'strict' })} className={chip(strict)}>
            Strict device
          </button>
        </div>
        {locked && cur.profile === 'strict' && <LockedLine until={lockUntil} what="Back to the phone profile" className="mt-2" />}
      </Card>

      {!strict && (
      <>
      <Card>
        <h3 className="text-[17px]">Evening window opens at</h3>
        <p className="mt-0.5 text-[15px] text-ink-soft">
          From then on, once today's sit is done, you can start your {s.windowMinutes} minutes.
        </p>
        <input
          type="time"
          value={start}
          onChange={(e) => {
            setStart(e.target.value);
            setDirty(true);
          }}
          className={`mt-3 min-h-12 rounded-xl border bg-white px-3 text-[18px] tabular-nums outline-none focus:border-indigo/50 ${earlierStart ? 'border-beni' : 'border-line'}`}
        />
        {locked && <LockedLine until={lockUntil} what={`Earlier than ${hhmm(cur.eveningStartMin)}`} className={`mt-2 ${earlierStart ? 'text-beni' : ''}`} />}
      </Card>

      <Card>
        <h3 className="text-[17px]">Last chance to start it</h3>
        <p className="mt-0.5 text-[15px] text-ink-soft">
          After this the window can't be started until tomorrow evening. One you started earlier still runs to its end.
        </p>
        <input
          type="time"
          value={latest}
          onChange={(e) => {
            setLatest(e.target.value);
            setDirty(true);
          }}
          className={`mt-3 min-h-12 rounded-xl border bg-white px-3 text-[18px] tabular-nums outline-none focus:border-indigo/50 ${windowOk && !laterLatest ? 'border-line' : 'border-beni'}`}
        />
        {locked && <LockedLine until={lockUntil} what={`Later than ${hhmm(cur.windowLatestStartMin)}`} className={`mt-2 ${laterLatest ? 'text-beni' : ''}`} />}
        {!windowOk && (
          <p className="mt-2 text-[14px] text-beni">
            Has to be after the evening start ({start}), or the window could never be started.
          </p>
        )}
      </Card>

      <Card>
        <h3 className="text-[17px]">Evening window length</h3>
        <p className="mt-0.5 text-[15px] text-ink-soft">One window a day, for all blocked apps together.</p>
        <div className="mt-3 flex gap-2">
          {LENGTHS.map((m) => (
            <button
              key={m}
              onClick={() => change({ windowMinutes: m })}
              disabled={locked && m > cur.windowMinutes}
              className={`${chip(s.windowMinutes === m)} disabled:opacity-40`}
            >
              {m} min
            </button>
          ))}
        </div>
        {locked && LENGTHS.some((m) => m > cur.windowMinutes) && <LockedLine until={lockUntil} what="Longer" className="mt-2" />}
      </Card>

      <Card>
        <h3 className="text-[17px]">A sit counts after</h3>
        <p className="mt-0.5 text-[15px] text-ink-soft">Minutes in your meditation app today, added up.</p>
        <div className="mt-3 flex gap-2">
          {THRESHOLDS.map((m) => (
            <button
              key={m}
              onClick={() => change({ sitThresholdMin: m })}
              disabled={locked && m < cur.sitThresholdMin}
              className={`min-h-12 flex-1 rounded-xl border text-[15px] font-semibold disabled:opacity-40 ${
                s.sitThresholdMin === m ? 'border-indigo bg-indigo-soft text-indigo' : 'border-line text-ink-soft'
              }`}
            >
              {m} min
            </button>
          ))}
        </div>
        {locked && THRESHOLDS.some((m) => m < cur.sitThresholdMin) && <LockedLine until={lockUntil} what="Lower" className="mt-2" />}
      </Card>
      </>
      )}

      <Card>
        <h3 className="text-[17px]">“Instead, maybe”</h3>
        <p className="mt-0.5 text-[15px] text-ink-soft">
          Shown on the block screen. Tapping one opens its app if you linked one, otherwise the home screen.
        </p>
        <ul className="mt-3 divide-y divide-line">
          {s.instead.map((v, i) => (
            <li key={`${v.text}-${i}`} className="flex min-h-12 items-center gap-2">
              <span className="min-w-0 flex-1">
                <span className="block text-[16px]">{v.text}</span>
                {v.pkg && <span className="block text-[13px] text-indigo">opens {labels(v.pkg)}</span>}
              </span>
              <button
                aria-label={`Link ${v.text} to an app`}
                onClick={() => setLinking(i)}
                className={`flex h-10 w-10 items-center justify-center rounded-full active:bg-line/60 ${v.pkg ? 'text-indigo' : 'text-ink-faint'}`}
              >
                <AppWindow size={18} />
              </button>
              <button
                aria-label={`Remove ${v.text}`}
                onClick={() => change({ instead: s.instead.filter((_, j) => j !== i) })}
                className="flex h-10 w-10 items-center justify-center rounded-full text-ink-faint active:bg-line/60"
              >
                <X size={18} />
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <input
            value={item}
            onChange={(e) => setItem(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addItem()}
            placeholder="Add something"
            className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-white px-3 text-[16px] outline-none placeholder:text-ink-faint focus:border-indigo/50"
          />
          <Button kind="outline" onClick={addItem} disabled={!item.trim()}>
            <Plus size={18} />
          </Button>
        </div>
      </Card>

      <TripEndRow r={r} setR={setR} onDelayed={setDelayed} />

      {linking !== null && s.instead[linking] && (
        <Sheet title={`“${s.instead[linking].text}” opens…`} onClose={() => setLinking(null)}>
          {s.instead[linking].pkg && (
            <Button
              kind="quiet"
              className="mb-2 w-full"
              onClick={() => {
                link(linking);
                setLinking(null);
              }}
            >
              No app, just the home screen
            </Button>
          )}
          <p className="mb-2 text-[14px] text-ink-soft">Blocked apps aren't in the list.</p>
          <AppPicker
            selected={new Set(s.instead[linking].pkg ? [s.instead[linking].pkg!] : [])}
            hide={hide}
            onToggle={(pkg) => {
              link(linking, pkg);
              setLinking(null);
            }}
          />
          <div className="h-4" />
        </Sheet>
      )}

      <div className="h-20" />
      <div className="fixed inset-x-0 mx-auto max-w-xl px-4 pb-3" style={{ bottom: 'calc(4rem + env(safe-area-inset-bottom))' }}>
        {error && <p className="mb-2 rounded-xl bg-paper px-3 py-2 text-center text-[14px] text-beni shadow-sm">{error}</p>}
        <Button className="w-full shadow-sm" disabled={!dirty || startMin === null || latestMin === null || !windowOk || earlierStart || laterLatest} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </Screen>
  );
}

/** The day the guard can be ended at once. Saved on its own: later at once, earlier after 24 hours. */
function TripEndRow({ r, setR, onDelayed }: { r: RulesState; setR: (r: RulesState) => void; onDelayed: (d: PendingChange[]) => void }) {
  const [day, setDay] = useState(r.rules.tripEnd);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setDay(r.rules.tripEnd), [r.rules.tripEnd]);
  const now = r.current.tripEnd;
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(day);
  // An earlier end (or a first one) is looser: not while locked.
  const lockedOut = r.lockUntil > 0 && valid && day !== now && !(now && day >= now);
  const set = async () => {
    setError(null);
    try {
      const res = await Guard.setRules({ tripEnd: day });
      setR(res);
      if (res.delayed?.length) {
        onDelayed(res.delayed);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Card>
      <h3 className="text-[17px]">Trip ends</h3>
      <p className="mt-0.5 text-[15px] text-ink-soft">
        {r.ended
          ? 'The guard was ended after the trip.'
          : now
            ? `From 04:00 on ${tripDate(now)}, Today and the block screen offer to end the guard at once.`
            : 'No end date: the guard keeps running until you release it.'}
      </p>
      {!r.ended && (
        <>
          <div className="mt-3 flex gap-2">
            <input
              type="date"
              aria-label="Trip end date"
              value={day}
              onChange={(e) => setDay(e.target.value)}
              className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-white px-3 text-[17px] tabular-nums outline-none focus:border-indigo/50"
            />
            <Button kind="outline" disabled={!valid || day === r.rules.tripEnd || lockedOut} onClick={() => void set()}>
              Set
            </Button>
          </div>
          <p className="mt-2 text-[14px] text-ink-soft">A later date applies at once. An earlier one waits 24 hours.</p>
          {r.lockUntil > 0 && <LockedLine until={r.lockUntil} what="An earlier end" className={`mt-1 ${lockedOut ? 'text-beni' : ''}`} />}
          {error && <p className="mt-1 text-[14px] text-beni">{error}</p>}
        </>
      )}
    </Card>
  );
}
