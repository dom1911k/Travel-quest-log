import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getMeta, setMeta } from './db';
import { buildHealth, longMissing, sameMissing, trackMissing, type Health, type HealthRow, type MissingSince } from './health';
import type { GuardStatus } from './guard';
import { useGuardStatus } from './useGuardStatus';

/**
 * Guard health, re-checked on every app open and resume (with the permission status). Also keeps
 * when each required item was first seen missing, for the calm line after an hour.
 */
export function useHealth(): { status: GuardStatus | null; health: Health | null; long: HealthRow[]; refresh: () => void } {
  const { status, refresh } = useGuardStatus();
  const remindTimes = useLiveQuery(() => db.todos.filter((t) => !t.archived && !!t.remindAt).count(), []);
  const health = useMemo(
    () => (status && remindTimes !== undefined ? buildHealth({ status, remindTimes: remindTimes > 0 }) : null),
    [status, remindTimes],
  );
  const [long, setLong] = useState<HealthRow[]>([]);
  useEffect(() => {
    if (!health) return;
    let gone = false;
    void (async () => {
      const now = Date.now();
      const prev = await getMeta<MissingSince>('healthMissing', {});
      const next = trackMissing(prev, health.missing, now);
      if (!sameMissing(prev, next)) await setMeta('healthMissing', next);
      if (!gone) setLong(longMissing(health, next, now));
    })();
    return () => {
      gone = true;
    };
  }, [health]);
  return { status, health, long, refresh };
}
