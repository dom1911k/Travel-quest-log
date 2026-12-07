import { useCallback, useEffect, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Guard, type RulesState } from './guard';

/** The guard's rules with what's waiting, refreshed when the app comes back to the front. */
export function useRules() {
  const [r, setR] = useState<RulesState | null>(null);
  const refresh = useCallback(() => {
    void Guard.getRules().then(setR);
  }, []);
  useEffect(() => {
    refresh();
    const sub = CapApp.addListener('resume', refresh);
    return () => {
      void sub.then((s) => s.remove());
    };
  }, [refresh]);
  return { r, setR, refresh };
}

/** App labels by package, loaded once (no icons). */
let labelCache: Promise<Record<string, string>> | null = null;
export function appLabels(): Promise<Record<string, string>> {
  labelCache ??= Guard.listApps({ icons: false }).then(({ apps }) => Object.fromEntries(apps.map((a) => [a.pkg, a.label])));
  return labelCache;
}

export function useAppLabels(): (pkg: string) => string {
  const [labels, setLabels] = useState<Record<string, string>>({});
  useEffect(() => {
    void appLabels().then(setLabels);
  }, []);
  return (pkg) => labels[pkg] ?? pkg;
}
