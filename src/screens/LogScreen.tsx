import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarDays, MapPin, NotebookPen } from 'lucide-react';
import type { Nav } from '../App';
import { PhotoThumb } from '../components/Photo';
import { CATEGORY_ICON } from '../components/QuestCard';
import { Button, Card, Screen } from '../components/ui';
import { db } from '../lib/db';
import { tripLog } from '../lib/journal';
import { cityName, dayInfo, type Quest } from '../lib/trip';
import { useTrip } from '../lib/useToday';

const dayTitle = (day: string) =>
  new Date(`${day}T12:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

/** "Look what I actually did." */
export function LogScreen({ nav }: { nav: Nav }) {
  const quests = useLiveQuery(() => db.quests.where('status').equals('done').toArray(), []);
  const days = useLiveQuery(() => db.days.toArray(), []);
  const { trip } = useTrip();
  if (!quests || !days) return <Screen title="Trip log">{null}</Screen>;
  const log = tripLog(quests, days);
  const pages = days.filter((d) => d.journalPhoto).length;

  return (
    <Screen
      title="Trip log"
      subtitle={log.length ? `${quests.length} quest${quests.length === 1 ? '' : 's'} done · ${pages} journal photo${pages === 1 ? '' : 's'}` : undefined}
    >
      <Button kind="outline" className="w-full" onClick={() => nav.open('review')}>
        <CalendarDays size={18} /> This week
      </Button>
      {!log.length && (
        <Card>
          <p className="text-[15px] leading-relaxed text-ink-soft">
            Nothing here yet. Finished quests land here with their one-line memory and photo, and so do the photos of
            your journal pages.
          </p>
        </Card>
      )}
      {log.map(({ day, items }) => {
        const stays = trip?.itinerary ?? [];
        const onTrip = stays.length > 0 && day >= stays[0].from && day < stays[stays.length - 1].to;
        const where = trip && onTrip ? dayInfo(trip, day).label : '';
        return (
          <section key={day} className="space-y-3">
            <div className="px-1 pt-3">
              <h2 className="text-[20px]">{dayTitle(day)}</h2>
              {where && <p className="text-[14px] text-ink-faint">{where}</p>}
            </div>
            {items.map((it, i) =>
              it.kind === 'quest' ? (
                <QuestMemory key={it.quest.id} q={it.quest} onClick={() => nav.open('quest', { id: it.quest.id })} />
              ) : (
                <Card key={`j${i}`} className="overflow-hidden p-0">
                  <PhotoThumb path={it.photo} className="aspect-[4/3] w-full" />
                  <p className="flex items-center gap-2 px-4 py-3 text-[15px] text-ink-soft">
                    <NotebookPen size={17} /> Journal page
                  </p>
                </Card>
              ),
            )}
          </section>
        );
      })}
    </Screen>
  );
}

function QuestMemory({ q, onClick }: { q: Quest; onClick: () => void }) {
  const Icon = CATEGORY_ICON[q.category] ?? MapPin;
  return (
    <button onClick={onClick} className="block w-full overflow-hidden rounded-2xl border border-line bg-paper text-left active:bg-line/40">
      {q.photo && <PhotoThumb path={q.photo} className="aspect-[4/3] w-full" />}
      <div className="p-4">
        <p className="flex items-center gap-1.5 text-[13px] font-semibold tracking-wide text-ink-faint uppercase">
          <Icon size={14} /> {q.city !== 'any' ? cityName(q.city) : 'Wherever'}
          {q.doneAt && <span className="font-normal normal-case">· {new Date(q.doneAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>}
        </p>
        <h3 className="mt-1 text-[19px] leading-snug">{q.title}</h3>
        {q.note && <p className="mt-1.5 font-display text-[16px] leading-relaxed text-ink-soft italic">“{q.note}”</p>}
      </div>
    </button>
  );
}
