import { useState } from 'react';
import { LockKeyhole, LockKeyholeOpen } from 'lucide-react';
import type { Nav } from '../App';
import { LockedLine } from '../components/Lock';
import { PendingList } from '../components/PendingList';
import { Button, Card, Screen, Skeleton } from '../components/ui';
import { Guard } from '../lib/guard';
import { waitLeft } from '../lib/pending';
import { useRules } from '../lib/useRules';

export function ProtectionScreen({ nav }: { nav: Nav }) {
  const { r, setR } = useRules();
  const [confirm, setConfirm] = useState(false);
  if (!r) return <Screen title="Escape protection" onBack={nav.back}><Skeleton /></Screen>;
  const release = r.pending.find((p) => p.kind === 'RELEASE');

  return (
    <Screen title="Escape protection" onBack={nav.back}>
      {r.released ? (
        <Card>
          <div className="flex items-start gap-3">
            <LockKeyholeOpen size={24} className="text-ink-faint" />
            <div className="min-w-0 flex-1">
              <h3 className="text-[17px]">Released</h3>
              <p className="mt-0.5 text-[15px] text-ink-soft">
                Settings and uninstalling work normally, and every change applies at once. Blocking still works while
                Accessibility is on.
              </p>
            </div>
          </div>
          <Button className="mt-3 w-full" onClick={() => void Guard.armGuard().then(setR)}>
            Guard again
          </Button>
          {!r.deviceAdmin && (
            <Button kind="outline" className="mt-2 w-full" onClick={() => void Guard.openSetting({ kind: 'admin' })}>
              Turn the device admin back on
            </Button>
          )}
        </Card>
      ) : (
        <Card>
          <div className="flex items-start gap-3">
            <LockKeyhole size={24} className="text-indigo" />
            <div className="min-w-0 flex-1">
              <h3 className="text-[17px]">{r.protected ? 'The guard protects itself' : 'Not protecting yet'}</h3>
              <p className="mt-0.5 text-[15px] text-ink-soft">
                {r.protected
                  ? 'Its App info page, its Accessibility switch and its device admin page close as soon as they open. Loosening a rule waits 24 hours.'
                  : 'Starts once Accessibility is on. Until then, changes apply at once.'}
              </p>
              {!r.deviceAdmin && (
                <p className="mt-2 text-[15px] text-ink">
                  The device admin is off, so a plain uninstall still works.{' '}
                  <button className="font-semibold text-indigo" onClick={() => void Guard.openSetting({ kind: 'admin' })}>
                    Turn it on
                  </button>
                </p>
              )}
            </div>
          </div>
        </Card>
      )}

      {!r.released && (
        <Card>
          <h3 className="text-[17px]">Release the guard</h3>
          {release ? (
            <>
              <p className="mt-0.5 text-[15px] text-ink-soft">
                Releases in <b className="text-ink">{waitLeft(release.dueAt, Date.now())}</b>. After that you can switch it
                off or uninstall normally. Changed your mind? Cancel below.
              </p>
              <Button kind="outline" className="mt-3 w-full" onClick={() => void Guard.cancelPending({ id: release.id }).then(setR)}>
                Keep the guard
              </Button>
            </>
          ) : confirm ? (
            <>
              <p className="mt-0.5 text-[15px] text-ink-soft">
                In 24 hours the Settings protection and the device admin let go, and every change applies at once. You
                can cancel any time before then.
              </p>
              <div className="mt-3 flex gap-2">
                <Button kind="outline" className="flex-1" onClick={() => setConfirm(false)}>
                  Not now
                </Button>
                <Button
                  className="flex-1"
                  onClick={() =>
                    void Guard.releaseGuard().then((x) => {
                      setR(x);
                      setConfirm(false);
                    })
                  }
                >
                  Start the 24 hours
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="mt-0.5 text-[15px] text-ink-soft">For the end of the trip, or if it ever gets in the way of something real.</p>
              <Button kind="outline" className="mt-3 w-full" disabled={r.lockUntil > 0} onClick={() => setConfirm(true)}>
                Release the guard…
              </Button>
              {r.lockUntil > 0 && <LockedLine until={r.lockUntil} className="mt-2" />}
            </>
          )}
        </Card>
      )}

      <PendingList r={r} setR={setR} title="Other changes waiting" kinds={['UNBLOCK', 'ADD_MEDITATION', 'ADD_DOMAIN', 'EVENING_START', 'WINDOW_MINUTES', 'LATEST_START', 'SIT_THRESHOLD', 'PROFILE']} />
    </Screen>
  );
}
