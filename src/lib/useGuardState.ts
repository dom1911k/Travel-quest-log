import { useCallback, useEffect, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Guard, type GuardState } from './guard';

/** The guard's day state (sit, window, timer). Refreshed on resume and every 30 s. */
export function useGuardState() {
  const [state, setState] = useState<GuardState | null>(null);
  const refresh = useCallback(async () => {
    try {
      setState(await Guard.getState());
    } catch {
      // Keep the last state: a failed read must not blank the screen.
    }
  }, []);
  useEffect(() => {
    void refresh();
    const sub = CapApp.addListener('resume', () => void refresh());
    const id = setInterval(() => void refresh(), 30_000);
    return () => {
      clearInterval(id);
      void sub.then((s) => s.remove());
    };
  }, [refresh]);
  return { state, setState, refresh };
}

/** Re-renders every second while [on], for countdowns. */
export function useTick(on: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [on]);
  return now;
}
