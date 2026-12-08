import { useState } from 'react';
import { Lock } from 'lucide-react';
import { Guard, type RulesState } from '../lib/guard';
import { LOCK_CHOICES, lockEnd, lockLabel, lockedText } from '../lib/lock';
import { describePending, waitLeft } from '../lib/pending';
import { useAppLabels } from '../lib/useRules';
import { ask } from './Confirm';
import { Sheet } from './Sheet';
import { toast } from './Toast';
import { Button, Card } from './ui';

/** "Locked until Mon, Dec 21 · 04:00", next to a control the lock holds. */
export function LockedLine({ until, what, className = '' }: { until: number; what?: string; className?: string }) {
  if (!until) return null;
  return (
    <p className={`flex items-center gap-1.5 text-[13px] text-ink-faint ${className}`}>
      <Lock size={13} className="shrink-0" />
      {what ? `${what}: locked until ${lockLabel(until)}` : lockedText(until)}
    </p>
  );
}

const choiceLabel = (d: number | null) => (d === null ? 'Until the trip ends' : `${d} days`);

/** Guard rules → Lock rules: 3, 7 or 14 days, or until the trip ends. Extending only. */
export function LockCard({ r, setR }: { r: RulesState; setR: (r: RulesState) => void }) {
  const [open, setOpen] = useState(false);
  const locked = r.lockUntil > 0;
  if (r.released || r.ended) return null;
  return (
    <Card>
      <div className="flex items-start gap-3">
        <Lock size={22} className={locked ? 'mt-0.5 text-indigo' : 'mt-0.5 text-ink-faint'} />
        <div className="min-w-0 flex-1">
          <h3 className="text-[17px]">{locked ? lockedText(r.lockUntil) : 'Lock rules'}</h3>
          <p className="mt-0.5 text-[15px] text-ink-soft">
            {locked
              ? 'Nothing can be loosened until then, not even with the 24-hour wait. Stricter changes still apply at once.'
              : 'For longer than 24 hours: while locked, nothing can be loosened at all.'}
          </p>
        </div>
      </div>
      <Button kind="outline" className="mt-3 w-full" onClick={() => setOpen(true)}>
        {locked ? 'Extend the lock…' : 'Lock rules…'}
      </Button>
      {open && <LockSheet r={r} setR={setR} onClose={() => setOpen(false)} />}
    </Card>
  );
}

function LockSheet({ r, setR, onClose }: { r: RulesState; setR: (r: RulesState) => void; onClose: () => void }) {
  const label = useAppLabels();
  const now = Date.now();
  const options = LOCK_CHOICES.map((days) => {
    const end = lockEnd(now, days, r.current.tripEnd);
    return { days, end, ok: end !== null && end > r.lockUntil };
  });
  const [pick, setPick] = useState<number | null | undefined>(options.find((o) => o.days === 7 && o.ok)?.days ?? options.find((o) => o.ok)?.days);
  const [error, setError] = useState<string | null>(null);
  const chosen = options.find((o) => o.days === pick && o.ok);
  const extending = r.lockUntil > 0;

  const lock = async () => {
    if (!chosen?.end) return;
    const now2 = Date.now();
    const ok = await ask({
      title: `${extending ? 'Extend the lock' : 'Lock the rules'} until ${lockLabel(chosen.end)}?`,
      text: (
        <>
          Until then nothing can be loosened, not even with the 24-hour wait. A lock can be extended, but never shortened or cancelled. The
          emergency pass and the evening window work as usual.
          {r.pending.length > 0 && (
            <>
              <span className="mt-3 block font-semibold text-ink">These pending changes will be cancelled:</span>
              {r.pending.map((p) => (
                <span key={p.id} className="block">
                  {describePending(p, label)} (due in {waitLeft(p.dueAt, now2)})
                </span>
              ))}
            </>
          )}
        </>
      ),
      action: extending ? 'Extend' : 'Lock',
    });
    if (!ok) return;
    try {
      const res = await Guard.lockRules({ days: chosen.days });
      setR(res);
      onClose();
      toast(lockedText(res.lockUntil));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Sheet title={extending ? 'Extend the lock' : 'Lock rules'} onClose={onClose}>
      <ul className="space-y-2">
        {options.map((o) => {
          const on = pick === o.days && o.ok;
          return (
            <li key={String(o.days)}>
              <button
                role="radio"
                aria-checked={on}
                disabled={!o.ok}
                onClick={() => setPick(o.days)}
                className={`flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 text-left ${on ? 'border-indigo bg-indigo-soft' : 'border-line'} ${o.ok ? 'active:bg-line/40' : 'opacity-45'}`}
              >
                <span className={`h-5 w-5 shrink-0 rounded-full border-2 ${on ? 'border-[6px] border-indigo' : 'border-line'}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-semibold">
                    {choiceLabel(o.days)}
                    {o.days === 7 ? ' (usual)' : ''}
                  </span>
                  <span className="block text-[14px] text-ink-soft">
                    {o.end === null
                      ? o.days === null
                        ? 'No trip end date set'
                        : 'Nothing left to lock'
                      : !o.ok
                        ? `Until ${lockLabel(o.end)}: shorter than the lock now`
                        : `Until ${lockLabel(o.end)}${o.days !== null && o.end === lockEnd(now, null, r.current.tripEnd) ? ' (the trip end)' : ''}`}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {error && <p className="mt-2 text-[14px] text-beni">{error}</p>}
      <Button className="mt-3 w-full" disabled={!chosen} onClick={() => void lock()}>
        {extending ? 'Extend' : 'Lock'}
      </Button>
      <div className="h-3" />
    </Sheet>
  );
}
