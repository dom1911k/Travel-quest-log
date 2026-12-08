import { useEffect, useState } from 'react';

interface T {
  text: string;
  ms: number;
  id: number;
  undo?: () => void | Promise<void>;
}
type Listener = (t: T | null) => void;
const listeners = new Set<Listener>();
let next = 1;

/** How long a toast with Undo stays. */
export const UNDO_TOAST_MS = 5000;

/**
 * A quiet line at the bottom of the screen that fades out. With `undo`, it carries an Undo
 * button for five seconds instead of asking "are you sure?" first.
 */
export function toast(text: string, o: number | { ms?: number; undo?: () => void | Promise<void> } = 2000) {
  const opts = typeof o === 'number' ? { ms: o } : o;
  const t: T = { text, ms: opts.ms ?? (opts.undo ? UNDO_TOAST_MS : 2000), id: next++, undo: opts.undo };
  listeners.forEach((l) => l(t));
}

export function Toasts() {
  const [t, setT] = useState<T | null>(null);
  const [fading, setFading] = useState(false);
  useEffect(() => {
    const l: Listener = (x) => {
      setFading(false);
      setT(x);
    };
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  useEffect(() => {
    if (!t) return;
    const fade = setTimeout(() => setFading(true), Math.max(0, t.ms - 400));
    const done = setTimeout(() => setT((cur) => (cur?.id === t.id ? null : cur)), t.ms);
    return () => {
      clearTimeout(fade);
      clearTimeout(done);
    };
  }, [t]);
  if (!t) return null;
  return (
    <div
      role="status"
      className={`fixed inset-x-0 z-50 mx-auto flex w-fit max-w-[92%] items-center gap-1 rounded-full bg-ink/90 py-1 text-center text-[14px] text-paper shadow-sm transition-opacity duration-400 ${
        t.undo ? 'pl-4 pr-1' : 'pointer-events-none px-4 py-2'
      } ${fading ? 'opacity-0' : 'opacity-100'}`}
      style={{ bottom: 'calc(5rem + env(safe-area-inset-bottom))' }}
    >
      <span className={t.undo ? 'py-1' : ''}>{t.text}</span>
      {t.undo && (
        <button
          onClick={() => {
            const u = t.undo!;
            setT(null);
            void u();
          }}
          className="min-h-11 rounded-full px-3 text-[14px] font-bold text-indigo-soft active:bg-paper/15"
        >
          Undo
        </button>
      )}
    </div>
  );
}
