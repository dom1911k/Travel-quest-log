import { useCallback, useEffect, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Guard, type GuardStatus } from './guard';

/** Guard permission status, refreshed whenever the app comes back from a Settings screen. */
export function useGuardStatus() {
  const [status, setStatus] = useState<GuardStatus | null>(null);
  const refresh = useCallback(() => {
    void Guard.getStatus().then(setStatus);
  }, []);
  useEffect(() => {
    refresh();
    const sub = CapApp.addListener('resume', refresh);
    return () => {
      void sub.then((s) => s.remove());
    };
  }, [refresh]);
  return { status, refresh };
}

export interface Permission {
  key: 'usage' | 'notifications' | 'accessibility' | 'admin' | 'overlay';
  title: string;
  why: string;
  ok: boolean;
  warn?: string;
  optional?: boolean;
}

export function permissions(s: GuardStatus): Permission[] {
  return [
    {
      key: 'usage',
      title: 'Usage access',
      why: 'Foreground time and foreground-service events of your meditation app.',
      ok: s.usageAccess,
    },
    {
      key: 'notifications',
      title: 'Notification access',
      why: 'Lets the app see whether the meditation app is playing while the screen is locked. Reads no notification text.',
      ok: s.notificationAccess,
      warn: s.notificationAccess && !s.notificationListenerConnected ? 'Allowed, but Android has not started the listener yet. Toggle it off and on again if this stays.' : undefined,
    },
    {
      key: 'accessibility',
      title: 'Accessibility',
      why: 'Shows the block screen over locked apps (from milestone 1). If it is off, nothing is blocked.',
      ok: s.accessibility,
      warn: s.accessibility && !s.accessibilityRunning ? 'Switched on, but the service is not running. Toggle it off and on again.' : undefined,
    },
    {
      key: 'admin',
      title: 'Device admin',
      why: 'Stops an impulsive uninstall. Released later with a 24-hour wait.',
      ok: s.deviceAdmin,
    },
    {
      key: 'overlay',
      title: 'Display over other apps',
      why: 'Only helps if the block screen is ever slow to appear.',
      ok: s.overlay,
      optional: true,
    },
  ];
}

export const requiredDone = (s: GuardStatus) => permissions(s).every((p) => p.ok || p.optional);
