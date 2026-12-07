import { useEffect, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Download } from 'lucide-react';
import { Button, Card } from './ui';
import { autoCheck, checkForUpdate, currentVersion, installUpdate, skipVersion, updatesSupported, type UpdateInfo } from '../lib/update';

/** Download + install flow for one available update. */
function UpdateBody({ u, onClose }: { u: UpdateInfo; onClose: () => void }) {
  const [progress, setProgress] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const busy = progress !== null && progress < 1;

  const start = async () => {
    setMsg(null);
    setProgress(0);
    try {
      const r = await installUpdate(u, setProgress);
      if (r === 'needs-permission') {
        setProgress(null);
        setMsg('Switch on “Allow from this source” for Japan Quest, come back, and tap Update again.');
      } else {
        setMsg('Tap “Update” in the Android window. Your settings and data are kept.');
      }
    } catch (e) {
      setProgress(null);
      setMsg(`${(e as Error).message}. Check the internet connection and try again.`);
    }
  };

  return (
    <div className="mt-3 space-y-3">
      <p className="text-[15px] text-ink-soft">
        Version <b className="text-ink">{u.version}</b> is ready (you have {u.current}), {(u.size / 1e6).toFixed(1)} MB.
      </p>
      {progress !== null && (
        <div className="h-2 overflow-hidden rounded-full bg-line">
          <div className="h-full bg-indigo transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      )}
      {msg && <p className="text-[14px] leading-snug text-ink">{msg}</p>}
      <div className="flex gap-2">
        <Button className="flex-1" onClick={() => void start()} disabled={busy}>
          {busy ? `${Math.round((progress ?? 0) * 100)}%` : 'Update'}
        </Button>
        <Button kind="outline" className="flex-1" onClick={onClose}>
          Later
        </Button>
      </div>
    </div>
  );
}

/** Settings card: current version and a manual check. */
export function UpdateCard() {
  const [version, setVersion] = useState('');
  const [state, setState] = useState<'idle' | 'checking' | 'none' | 'error'>('idle');
  const [update, setUpdate] = useState<UpdateInfo | null>(null);

  useEffect(() => {
    void currentVersion().then(setVersion);
  }, []);

  if (!updatesSupported()) return null;

  const check = async () => {
    setState('checking');
    try {
      const u = await checkForUpdate();
      setUpdate(u);
      setState(u ? 'idle' : 'none');
    } catch {
      setState('error');
    }
  };

  return (
    <Card>
      <div className="flex items-center gap-3">
        <Download size={22} className="text-indigo" />
        <div className="flex-1">
          <div className="text-[16px] font-semibold">App updates</div>
          <div className="text-[14px] text-ink-soft">Version {version}</div>
        </div>
        <Button kind="outline" onClick={() => void check()} disabled={state === 'checking'}>
          {state === 'checking' ? 'Checking…' : 'Check'}
        </Button>
      </div>
      {state === 'none' && <p className="mt-2 text-[14px] text-ink-soft">This is the newest version.</p>}
      {state === 'error' && <p className="mt-2 text-[14px] text-ink-soft">Couldn't reach GitHub. Are you online?</p>}
      {update && <UpdateBody u={update} onClose={() => setUpdate(null)} />}
    </Card>
  );
}

/** Quiet card on Today when the automatic check finds a new version (on open and on return). */
export function UpdateNotice() {
  const [update, setUpdate] = useState<UpdateInfo | null>(null);

  useEffect(() => {
    const check = () => void autoCheck().then((u) => u && setUpdate(u));
    check();
    const sub = CapApp.addListener('resume', check);
    return () => {
      void sub.then((s) => s.remove());
    };
  }, []);

  if (!update) return null;
  return (
    <Card>
      <div className="flex items-center gap-3">
        <Download size={22} className="text-indigo" />
        <h3 className="flex-1 text-[17px]">A new version is available</h3>
      </div>
      <UpdateBody u={update} onClose={() => setUpdate(null)} />
      <button
        className="mt-2 min-h-11 w-full text-[14px] text-ink-faint"
        onClick={() => {
          skipVersion(update.version);
          setUpdate(null);
        }}
      >
        Skip this version
      </button>
    </Card>
  );
}
