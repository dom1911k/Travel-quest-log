import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, Trash2 } from 'lucide-react';
import { Sheet } from './Sheet';
import { Button } from './ui';
import { PhotoStrip, usePress } from './PhotoStrip';
import { CollectionChips } from './CollectionChips';
import { toast } from './Toast';
import { db, deleteMoment, saveMoment, setMeta } from '../lib/db';
import { chapterKey, type Moment } from '../lib/album';
import { pickPhotos, takePhoto, type Shot } from '../lib/photos';
import { lightTap } from '../lib/haptics';
import { cityName, dayKey } from '../lib/trip';
import { useDayRecord, useToday, useTrip } from '../lib/useToday';

/**
 * After the shot: the photo, an optional line, more photos, and Save. A moment keeps its day,
 * time and city, and can belong to a quest and a collection. With `moment`, edits that one
 * (and offers Delete, with Undo on the toast).
 */
export function MomentSheet({ initial = [], moment, collectionId, onClose }: { initial?: Shot[]; moment?: Moment; collectionId?: string; onClose: () => void }) {
  const t = useToday();
  const { trip } = useTrip();
  const rec = useDayRecord(t?.today.day ?? '');
  const [photos, setPhotos] = useState(moment?.photos ?? initial.map((s) => s.path));
  const [text, setText] = useState(moment?.text ?? '');
  // The quest it belongs to, if any, and (separately) a collection.
  const [link, setLink] = useState(moment?.questId ? `q:${moment.questId}` : '');
  const [collection, setCollection] = useState<string | undefined>(moment ? moment.collectionId : collectionId);
  const cities = t?.today.cities ?? [];
  const quests = useLiveQuery(() => db.quests.toArray(), []) ?? [];
  const today = t?.today.day ?? dayKey();
  const nearby = quests
    .filter((q) => q.id === moment?.questId || q.id === rec?.questId || (q.status === 'open' && cities.includes(q.city)) || (q.doneAt && dayKey(q.doneAt) === today))
    .sort((a, b) => (a.id === rec?.questId ? -1 : b.id === rec?.questId ? 1 : a.title.localeCompare(b.title)));

  const save = async () => {
    if (!photos.length) return;
    if (moment) {
      await saveMoment({ ...moment, text, photos, questId: link.startsWith('q:') ? link.slice(2) : undefined, collectionId: collection });
      onClose();
      return;
    }
    const at = initial[0]?.takenAt ?? Date.now();
    const day = dayKey(at);
    let city = t?.today.city ?? '';
    if (day !== today && trip) {
      const k = chapterKey(trip, day);
      if (k.startsWith('stay-')) city = trip.itinerary[Number(k.slice(5))].city;
    }
    await saveMoment({
      day,
      at,
      city,
      text,
      photos,
      questId: link.startsWith('q:') ? link.slice(2) : undefined,
      collectionId: collection,
    });
    lightTap();
    toast('Added to the Album');
    onClose();
  };

  return (
    <Sheet title={moment ? 'This moment' : t ? `A moment in ${cityName(t.today.city)}` : 'A moment'} onClose={onClose}>
      <PhotoStrip photos={photos} onChange={setPhotos} addLabel="Add a photo" />
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && void save()}
        placeholder="One line (optional)"
        className="min-h-12 w-full rounded-xl border border-line bg-white px-3 text-[16px] outline-none placeholder:text-ink-faint focus:border-indigo/50"
      />
      <select
        value={link}
        onChange={(e) => setLink(e.target.value)}
        aria-label="Part of"
        className="min-h-12 w-full rounded-xl border border-line bg-white px-3 text-[15px] text-ink-soft outline-none"
      >
        <option value="">Just a moment</option>
        {nearby.length > 0 && (
          <optgroup label="Quest">
            {nearby.map((q) => (
              <option key={q.id} value={`q:${q.id}`}>
                {q.id === rec?.questId ? `Today: ${q.title}` : q.title}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      <CollectionChips value={collection} onChange={setCollection} />
      <div className="flex gap-2">
        {moment && (
          <button
            onClick={() =>
              void deleteMoment(moment.id).then((undo) => {
                onClose();
                toast('Moment deleted', { undo });
              })
            }
            aria-label="Delete this moment"
            className="flex min-h-12 w-14 items-center justify-center rounded-xl border border-beni/30 text-beni active:bg-beni/10"
          >
            <Trash2 size={19} />
          </button>
        )}
        <Button className="flex-1" disabled={!photos.length} onClick={() => void save()}>
          Save
        </Button>
      </div>
      <div className="h-2" />
    </Sheet>
  );
}

/** The round camera button: tap for the camera, press and hold for the gallery. */
const HELD = 'captureHeld';

/** Under the capture button until it has been held once: how to reach the gallery. */
export function CaptureHint() {
  const held = useLiveQuery(() => db.meta.get(HELD).then((m) => !!m?.value), [], true);
  if (held) return null;
  return <p className="-mt-3 mb-1 pr-1 text-right text-[13px] text-ink-faint">Tap for camera · hold for gallery</p>;
}

export function CaptureButton({ collectionId, className = '' }: { collectionId?: string; className?: string }) {
  const [shots, setShots] = useState<Shot[] | null>(null);
  const press = usePress(
    () => void takePhoto().then((s) => s && setShots([s])),
    () => {
      void setMeta(HELD, true);
      void pickPhotos(6).then((s) => s.length && setShots(s));
    },
  );
  return (
    <>
      <button
        {...press}
        aria-label="Capture a moment (hold for the gallery)"
        className={`flex h-12 w-12 shrink-0 select-none items-center justify-center rounded-full bg-indigo text-paper shadow-sm active:bg-indigo/85 ${className}`}
      >
        <Camera size={22} />
      </button>
      {shots && <MomentSheet initial={shots} collectionId={collectionId} onClose={() => setShots(null)} />}
    </>
  );
}
