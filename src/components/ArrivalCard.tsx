import { MapPinned } from 'lucide-react';
import type { Nav } from '../App';
import { setStayPick } from '../lib/db';
import { SHORTLIST_MAX, type StayRef } from '../lib/shortlist';
import { Button, Card } from './ui';

/** On the first day of a stay (or from 18:00 the evening before): pick up to six for it. */
export function ArrivalCard({ stay, nav }: { stay: StayRef; nav: Nav }) {
  return (
    <Card className="bg-indigo-soft/50">
      <p className="flex items-center gap-2 text-[12px] font-bold tracking-wider text-ink-faint">
        <MapPinned size={15} /> NEW STAY
      </p>
      <h3 className="mt-1 font-display text-[21px] leading-snug">
        Pick up to {SHORTLIST_MAX} for {stay.stay.label}
      </h3>
      <p className="mt-1 text-[15px] text-ink-soft">Your own quests are in already. The rest starts as a proposal you can change.</p>
      <div className="mt-3 flex gap-2">
        <Button className="flex-1" onClick={() => nav.open('shortlist', { stay: stay.key })}>
          Pick
        </Button>
        <Button kind="quiet" onClick={() => void setStayPick(stay.key, { ids: [], skipped: true, at: Date.now() })}>
          Skip
        </Button>
      </div>
    </Card>
  );
}
