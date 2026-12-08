import { useState } from 'react';
import { Guard } from '../lib/guard';
import { Button, Card } from './ui';

/** From 04:00 on the trip's last day: end the guard at once, or leave it running. */
export function TripEndCard({ onEnded }: { onEnded: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = async () => {
    setBusy(true);
    setError(null);
    try {
      await Guard.endGuard();
      onEnded();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="bg-indigo-soft/50">
      <p className="text-[12px] font-bold tracking-wider text-ink-faint">THE TRIP IS OVER</p>
      <h3 className="mt-1 font-display text-[22px]">End the guard?</h3>
      <p className="mt-1 text-[15px] text-ink-soft">
        Blocking stops right away, and the guard lets go of Settings. The log, the album and everything you wrote stay. If you'd rather keep
        it running for now, just leave this.
      </p>
      {error && <p className="mt-2 text-[14px] text-beni">{error}</p>}
      <Button className="mt-3 w-full" disabled={busy} onClick={() => void end()}>
        End the guard now
      </Button>
    </Card>
  );
}
