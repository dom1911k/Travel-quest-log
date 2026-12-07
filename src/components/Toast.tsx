import { useEffect, useState } from 'react';

type Listener = (t: { text: string; ms: number; id: number }) => void;
const listeners = new Set<Listener>();
let next = 1;

/** A quiet line at the bottom of the screen that fades out. */
export function toast(text: string, ms = 2000) {
  const t = { text, ms, id: next++ };
  listeners.forEach((l) => l(t));
}

export function Toasts() {
  const [t, setT] = useState<{ text: string; ms: number; id: number } | null>(null);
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
      className={`pointer-events-none fixed inset-x-0 z-50 mx-auto w-fit max-w-[90%] rounded-full bg-ink/85 px-4 py-2 text-center text-[14px] text-paper transition-opacity duration-400 ${fading ? 'opacity-0' : 'opacity-100'}`}
      style={{ bottom: 'calc(5rem + env(safe-area-inset-bottom))' }}
    >
      {t.text}
    </div>
  );
}
