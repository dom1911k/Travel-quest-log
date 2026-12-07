import { useEffect, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Guard } from './guard';

/** 20:00 until the 04:00 reset. */
export const isEveningHour = (hour: number) => hour >= 20 || hour < 4;

/**
 * Switches the whole app to the warm dark palette in the evening and whenever Android is in
 * dark mode. Checked every minute and when the app comes back to the front.
 */
export function useEveningPalette() {
  const [hour, setHour] = useState(() => new Date().getHours());
  const [systemDark, setSystemDark] = useState(false);
  useEffect(() => {
    const check = () => {
      setHour(new Date().getHours());
      void Guard.systemDark()
        .then((r) => setSystemDark(r.dark))
        .catch(() => undefined);
    };
    check();
    const id = window.setInterval(check, 60_000);
    const sub = CapApp.addListener('resume', check);
    return () => {
      window.clearInterval(id);
      void sub.then((s) => s.remove());
    };
  }, []);
  const on = systemDark || isEveningHour(hour);
  useEffect(() => {
    document.documentElement.classList.toggle('evening', on);
    void Guard.setEvening({ on }).catch(() => undefined);
  }, [on]);
  return on;
}
