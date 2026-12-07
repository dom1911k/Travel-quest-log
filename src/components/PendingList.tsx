import { Hourglass } from 'lucide-react';
import { Guard, type PendingChange, type PendingKind, type RulesState } from '../lib/guard';
import { describePending, waitLeft } from '../lib/pending';
import { useAppLabels } from '../lib/useRules';
import { Card } from './ui';

/** Changes waiting out their 24 hours, each with a Cancel (cancelling is always instant). */
export function PendingList({ r, setR, kinds, title = 'Waiting 24 hours' }: {
  r: RulesState;
  setR: (r: RulesState) => void;
  kinds?: PendingKind[];
  title?: string;
}) {
  const label = useAppLabels();
  const list = r.pending.filter((p) => !kinds || kinds.includes(p.kind));
  if (!list.length) return null;
  const now = Date.now();
  return (
    <Card>
      <div className="flex items-center gap-2">
        <Hourglass size={18} className="text-ink-faint" />
        <h3 className="text-[17px]">{title}</h3>
      </div>
      <ul className="mt-2 divide-y divide-line">
        {list.map((p) => (
          <PendingRow key={p.id} p={p} text={describePending(p, label)} left={waitLeft(p.dueAt, now)} onCancel={() => void Guard.cancelPending({ id: p.id }).then(setR)} />
        ))}
      </ul>
    </Card>
  );
}

function PendingRow({ p, text, left, onCancel }: { p: PendingChange; text: string; left: string; onCancel: () => void }) {
  return (
    <li className="flex min-h-14 items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-[16px]">{text}</p>
        <p className="text-[14px] text-ink-soft">
          {p.kind === 'RELEASE' ? 'Releases' : 'Goes through'} in {left}
        </p>
      </div>
      <button onClick={onCancel} className="min-h-11 rounded-xl px-3 text-[15px] font-semibold text-indigo active:bg-indigo-soft">
        Cancel
      </button>
    </li>
  );
}

/** Shown after saving when part of the change has to wait. */
export function DelayedNotice({ delayed }: { delayed?: PendingChange[] }) {
  const label = useAppLabels();
  if (!delayed?.length) return null;
  return (
    <Card className="bg-indigo-soft/60">
      <h3 className="text-[17px]">Saved. Part of it waits 24 hours</h3>
      <p className="mt-1 text-[15px] text-ink-soft">
        Anything that loosens the guard goes through tomorrow at this time, so it's a decision and not an impulse:
      </p>
      <ul className="mt-2 list-disc pl-5 text-[15px]">
        {delayed.map((p) => (
          <li key={p.id}>{describePending(p, label)}</li>
        ))}
      </ul>
    </Card>
  );
}
