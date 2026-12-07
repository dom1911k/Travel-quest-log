import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Camera } from 'lucide-react';
import { Sheet } from './Sheet';
import { Button } from './ui';
import { PhotoStrip, usePress } from './PhotoStrip';
import { toast } from './Toast';
import { db, getMeta, saveMoment } from '../lib/db';
import { chapterKey } from '../lib/album';
import { pickPhotos, takePhoto, type Shot } from '../lib/photos';
import { lightTap } from '../lib/haptics';
import { cityName, dayKey, type Collection } from '../lib/trip';
import { useDayRecord, useToday, useTrip } from '../lib/useToday';

/**
 * After the shot: the photo, an optional line, more photos, and Save. A moment keeps its day,
 * time and city, and can belong to a quest or a collection.
 */
export function MomentSheet({ initial, collectionId, onClose }: { initial: Shot[]; collectionId?: string; onClose: () => void }) {
  const t = useToday();
  const { trip } = useTrip();
  const rec = useDayRecord(t?.today.day ?? '');
  const [photos, setPhotos] = useState(initial.map((s) => s.path));
  const [text, setText] = useState('');
  const [link, setLink] = useState(collectionId ? `c:${collectionId}` : '');
  const collections = useLiveQuery(() => getMeta<Collection[]>('collections', []), []) ?? [];
  const cities = t?.today.cities ?? [];
  const quests = useLiveQuery(() => db.quests.toArray(), []) ?? [];
  const today = t?.today.day ?? dayKey();
  const nearby = quests
    .filter((q) => q.id === rec?.questId || (q.status === 'open' && cities.includes(q.city)) || (q.doneAt && dayKey(q.doneAt) === today))
    .sort((a, b) => (a.id === rec?.questId ? -1 : b.id === rec?.questId ? 1 : a.title.localeCompare(b.title)));

  const save = async () => {
    if (!photos.length) return;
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
      collectionId: link.startsWith('c:') ? link.slice(2) : undefined,
    });
    lightTap();
    toast('Added to the Album');
    onClose();
  };

  return (
    <Sheet title={t ? `A moment in ${cityName(t.today.city)}` : 'A moment'} onClose={onClose}>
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
        {collections.length > 0 && (
          <optgroup label="Collection">
            {collections.map((c) => (
              <option key={c.id} value={`c:${c.id}`}>
                {c.title}
              </option>
            ))}
          </optgroup>
        )}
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
      <Button className="w-full" disabled={!photos.length} onClick={() => void save()}>
        Save
      </Button>
      <div className="h-2" />
    </Sheet>
  );
}

/** The round camera button: tap for the camera, press and hold for the gallery. */
export function CaptureButton({ collectionId, className = '' }: { collectionId?: string; className?: string }) {
  const [shots, setShots] = useState<Shot[] | null>(null);
  const press = usePress(
    () => void takePhoto().then((s) => s && setShots([s])),
    () => void pickPhotos(6).then((s) => s.length && setShots(s)),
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
