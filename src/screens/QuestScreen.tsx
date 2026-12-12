import { useState } from 'react';
import { CalendarCheck, Check, MapPin, MoonStar, RotateCcw, SkipForward, Trash2 } from 'lucide-react';
import type { Nav } from '../App';
import { Button, Card, Screen, Skeleton } from '../components/ui';
import { notForMe, questChips, WithPicker } from '../components/QuestCard';
import { DoneSheet } from '../components/DoneSheet';
import { PhotoStrip } from '../components/PhotoStrip';
import { openViewerAt } from '../components/PhotoViewer';
import { useAlbum } from '../lib/useAlbum';
import { deleteQuest, pickForToday, pickForTomorrow, reopen, setQuestPhotos, setWith } from '../lib/db';
import { mapsHref } from '../lib/maps';
import { CATEGORIES, cityName } from '../lib/trip';
import { dateTime } from '../lib/format';
import { useQuest } from '../lib/useToday';
import { ask } from '../components/Confirm';

export function QuestScreen({ nav, id }: { nav: Nav; id: string }) {
  const q = useQuest(id);
  const [doneOpen, setDoneOpen] = useState(false);
  const album = useAlbum();
  const mine = album?.photos.filter((p) => p.questId === id) ?? [];

  if (!q) return <Screen title="" onBack={nav.back}><Skeleton blocks={['h-24', 'h-40']} /></Screen>;
  const category = CATEGORIES.find((c) => c.id === q.category)?.label ?? q.category;

  return (
    <Screen title={q.title} subtitle={q.titleJa} onBack={nav.back}>
      <p className="px-1 text-[14px] text-ink-faint">
        {cityName(q.city)} · {category}
        {q.source === 'mine' ? ' · yours' : ''}
      </p>
      {q.why && <p className="px-1 text-[16px] leading-relaxed text-ink">{q.why}</p>}
      <div className="flex flex-wrap gap-1.5 px-1">
        {questChips(q).map((c) => (
          <span key={c} className="rounded-full bg-paper px-2.5 py-1 text-[13px] text-ink-soft">
            {c}
          </span>
        ))}
      </div>
      <div className="px-1">
        <WithPicker value={q.with ?? 'either'} onChange={(w) => void setWith(q.id, w)} />
      </div>

      {q.status === 'done' && (
        <Card className="border-matcha/40">
          <p className="flex items-center gap-2 text-[16px] font-semibold text-matcha">
            <Check size={18} strokeWidth={2.6} /> Done {q.doneAt ? dateTime(q.doneAt).slice(0, 10) : ''}
          </p>
          {q.note && <p className="mt-1 text-[15px] text-ink">“{q.note}”</p>}
          <div className="mt-3">
            <PhotoStrip
              photos={mine.map((p) => p.path)}
              onChange={(p) => void setQuestPhotos(q.id, p)}
              onOpen={(i) => {
                const path = mine[i].path;
                const day = mine[i].day;
                openViewerAt(album ? album.dayPhotos(day) : mine, path);
              }}
              addLabel="Add photos"
              removeLabel="Remove from this quest"
              removeNote="It stays in the Album, just not with this quest."
              noCover
            />
          </div>
        </Card>
      )}

      <div className="space-y-2">
        <a href={mapsHref(q)} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-indigo/40 text-[15px] font-semibold text-indigo active:bg-indigo-soft">
          <MapPin size={18} /> Open in Maps
        </a>
        {q.status !== 'done' && (
          <>
            <Button className="w-full" onClick={() => void pickForToday(q.id).then(() => nav.tab('today'))}>
              <CalendarCheck size={18} /> Make it today’s thing
            </Button>
            <Button kind="outline" className="w-full" onClick={() => void pickForTomorrow(q.id).then(() => nav.tab('today'))}>
              <MoonStar size={18} /> Tomorrow’s thing
            </Button>
            <Button kind="outline" className="w-full" onClick={() => setDoneOpen(true)}>
              <Check size={18} /> Mark done
            </Button>
          </>
        )}
        {q.status === 'done' && (
          <Button kind="outline" className="w-full" onClick={() => setDoneOpen(true)}>
            Edit the line or photos
          </Button>
        )}
        <div className="flex gap-2">
          {q.status === 'open' ? (
            <Button kind="quiet" className="flex-1" onClick={() => void notForMe(q)}>
              <SkipForward size={18} /> Not for me
            </Button>
          ) : (
            <Button kind="quiet" className="flex-1" onClick={() => void reopen(q.id)}>
              <RotateCcw size={18} /> {q.status === 'done' ? 'Not done after all' : 'Bring it back'}
            </Button>
          )}
          {q.source === 'mine' && (
            <Button
              kind="quiet"
              onClick={() => {
                void ask({ title: 'Delete this quest?', text: `“${q.title}” goes. Its photos stay in the Album.`, action: 'Delete', danger: true }).then(
                  (ok) => ok && void deleteQuest(q.id).then(nav.back),
                );
              }}
            >
              <Trash2 size={18} />
            </Button>
          )}
        </div>
      </div>
      {doneOpen && <DoneSheet quest={q} onClose={() => setDoneOpen(false)} />}
    </Screen>
  );
}
