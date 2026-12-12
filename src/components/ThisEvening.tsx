import { Star } from 'lucide-react';
import type { Nav } from '../App';
import { Button, Card } from './ui';
import { TodoRowView } from './HabitStrip';
import type { TodoRow } from '../lib/useTodos';
import { QuestCard } from './QuestCard';
import { PhotoThumb } from './Photo';
import { openViewerAt } from './PhotoViewer';
import type { DayRecord } from '../lib/db';
import type { AlbumPhoto } from '../lib/album';
import { cityName, type DayInfo, type Quest } from '../lib/trip';

/**
 * From 18:00: the evening's three small things together at the top. The journal page,
 * tomorrow's one thing, and starring today's photo (only when there are photos).
 */
export function ThisEvening({
  today,
  tomorrow,
  rec,
  tomorrowThing,
  photos,
  journal,
  nav,
}: {
  today: DayInfo;
  tomorrow: DayInfo;
  rec?: DayRecord;
  tomorrowThing?: Quest;
  photos: AlbumPhoto[];
  /** The journal to-do, when it's due today. */
  journal?: TodoRow;
  nav: Nav;
}) {
  // The day's picked cover (the star, for now).
  const star = rec?.cover ? photos.find((p) => p.id === rec.cover)?.path : undefined;
  return (
    <Card className="divide-y divide-line py-1">
      <p className="pt-2 pb-1 text-[12px] font-bold tracking-wider text-ink-faint">THIS EVENING</p>
      {journal && <TodoRowView row={journal} info={today} rec={rec} />}

      <div className="py-3">
        {tomorrow.city !== today.city && <p className="mb-2 text-[15px] text-ink-soft">Tomorrow you're in {cityName(tomorrow.city)}.</p>}
        {tomorrowThing ? (
          <>
            <p className="mb-1.5 text-[13px] text-ink-faint">Tomorrow’s one thing</p>
            <QuestCard q={tomorrowThing} onClick={() => nav.open('quest', { id: tomorrowThing.id })} />
            <Button kind="quiet" className="-ml-4 mt-1" onClick={() => nav.open('giveMeADay', { for: 'tomorrow' })}>
              Change
            </Button>
          </>
        ) : (
          <Button kind="outline" className="w-full" onClick={() => nav.open('giveMeADay', { for: 'tomorrow' })}>
            Pick tomorrow’s one thing
          </Button>
        )}
      </div>

      {photos.length > 0 && (
        <div className="py-3">
          {star ? (
            <button onClick={() => openViewerAt(photos, star)} className="flex w-full items-center gap-3 text-left">
              <PhotoThumb path={star} className="h-14 w-14 rounded-xl" />
              <span className="text-[16px] leading-snug">
                <Star size={16} className="mr-1.5 inline -translate-y-px align-middle fill-[#e8c36a] text-[#e8c36a]" />
                Today’s photo is starred
              </span>
            </button>
          ) : (
            <>
              <p className="mb-2 text-[16px] leading-snug">
                <Star size={16} className="mr-1.5 inline -translate-y-px align-middle text-ink-faint" />
                Star today’s photo <span className="text-[14px] text-ink-faint">· open one, tap the star</span>
              </p>
              <div className="flex gap-1.5 overflow-x-auto">
                {photos.slice(-8).reverse().map((p) => (
                  <button key={p.id} onClick={() => openViewerAt(photos, p.path)} aria-label="Open to star" className="shrink-0 overflow-hidden rounded-xl">
                    <PhotoThumb path={p.path} className="h-16 w-16" />
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
