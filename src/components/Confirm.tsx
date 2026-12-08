import { useEffect, useState, type ReactNode } from 'react';
import { Sheet } from './Sheet';
import { Button } from './ui';

interface Question {
  title: string;
  text?: ReactNode;
  /** The action, e.g. "Delete". */
  action: string;
  /** Destructive: the action shows in muted red. */
  danger?: boolean;
  cancel?: string;
}

type Pending = Question & { resolve: (ok: boolean) => void };
const listeners = new Set<(p: Pending | null) => void>();
let current: Pending | null = null;

/**
 * Asks in a sheet instead of window.confirm(). Cancel is the default: it's the filled button,
 * and closing the sheet (outside tap, Android back) counts as Cancel.
 */
export function ask(q: Question): Promise<boolean> {
  current?.resolve(false);
  return new Promise((resolve) => {
    current = { ...q, resolve };
    listeners.forEach((l) => l(current));
  });
}

function answer(ok: boolean) {
  const p = current;
  current = null;
  listeners.forEach((l) => l(null));
  p?.resolve(ok);
}

export function ConfirmHost() {
  const [q, setQ] = useState<Pending | null>(current);
  useEffect(() => {
    listeners.add(setQ);
    return () => {
      listeners.delete(setQ);
    };
  }, []);
  if (!q) return null;
  return (
    <Sheet title={q.title} onClose={() => answer(false)}>
      {q.text && <div className="text-[15px] leading-relaxed text-ink-soft">{q.text}</div>}
      <div className="flex gap-2">
        <Button className="flex-1" onClick={() => answer(false)}>
          {q.cancel ?? 'Cancel'}
        </Button>
        <button
          onClick={() => answer(true)}
          className={`inline-flex min-h-12 flex-1 items-center justify-center rounded-xl border px-4 text-[15px] font-semibold ${
            q.danger ? 'border-beni/40 text-beni active:bg-beni/10' : 'border-indigo/40 text-indigo active:bg-indigo-soft'
          }`}
        >
          {q.action}
        </button>
      </div>
      <div className="h-1" />
    </Sheet>
  );
}
