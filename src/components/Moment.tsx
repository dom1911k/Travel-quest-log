import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, ImagePlus } from 'lucide-react';
import { Sheet } from './Sheet';
import { Button } from './ui';
import { PhotoStrip } from './PhotoStrip';
import { CollectionChips } from './CollectionChips';
import { toast } from './Toast';
import { addPhotos, db } from '../lib/db';
import { MAX_PHOTOS } from '../lib/album';
import { pickPhotos, takePhoto, type Shot } from '../lib/photos';
import { lightTap } from '../lib/haptics';
import { cityName, dayKey } from '../lib/trip';
import { useDayRecord, useToday } from '../lib/useToday';

/**
 * After the shot (or the gallery): the photos, an optional line, more photos, and Save. Each
 * photo is filed under the day it was taken; the line goes on the first. It can belong to a
 * quest and a collection.
 */
export function MomentSheet({ initial = [], collectionId, onClose }: { initial?: Shot[]; collectionId?: string; onClose: () => void }) {
  const t = useToday();
  const rec = useDayRecord(t?.today.day ?? '');
  const [photos, setPhotos] = useState(initial.map((s) => s.path));
  const [text, setText] = useState('');
  // The quest it belongs to, if any, and (separately) a collection.
  const [link, setLink] = useState('');
  const [collection, setCollection] = useState<string | undefined>(collectionId);
  const cities = t?.today.cities ?? [];
  const quests = useLiveQuery(() => db.quests.toArray(), []) ?? [];
  const today = t?.today.day ?? dayKey();
  const nearby = quests
    .filter((q) => q.id === rec?.questId || (q.status === 'open' && cities.includes(q.city)) || (q.doneAt && dayKey(q.doneAt) === today))
    .sort((a, b) => (a.id === rec?.questId ? -1 : b.id === rec?.questId ? 1 : a.title.localeCompare(b.title)));

  const save = async () => {
    if (!photos.length) return;
    const rows = await addPhotos(photos, {
      caption: text,
      questId: link.startsWith('q:') ? link.slice(2) : undefined,
      collectionIds: collection ? [collection] : [],
    });
    lightTap();
    const days = new Set(rows.map((r) => r.day)).size;
    toast(rows.length === 1 ? 'Added to the Album' : days > 1 ? `Added ${rows.length} photos to ${days} days` : `Added ${rows.length} photos to the Album`);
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
      <Button className="w-full" disabled={!photos.length} onClick={() => void save()}>
        Save
      </Button>
      <div className="h-2" />
    </Sheet>
  );
}

/** The round camera button: opens the camera, then the moment sheet. */
export function CaptureButton({ collectionId, className = '' }: { collectionId?: string; className?: string }) {
  const [shots, setShots] = useState<Shot[] | null>(null);
  return (
    <>
      <button
        onClick={() => void takePhoto().then((s) => s && setShots([s]))}
        aria-label="Take a photo"
        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-indigo text-paper shadow-sm active:bg-indigo/85 ${className}`}
      >
        <Camera size={22} />
      </button>
      {shots && <MomentSheet initial={shots} collectionId={collectionId} onClose={() => setShots(null)} />}
    </>
  );
}

/**
 * Photos you already took: opens the gallery, up to six become one moment, filed under the day
 * the first was taken.
 */
export function GalleryButton({ collectionId, className = '' }: { collectionId?: string; className?: string }) {
  const [shots, setShots] = useState<Shot[] | null>(null);
  return (
    <>
      <button
        onClick={() => void pickPhotos(MAX_PHOTOS).then((s) => s.length && setShots(s))}
        aria-label="Add photos from the gallery"
        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-indigo/40 text-indigo active:bg-indigo-soft ${className}`}
      >
        <ImagePlus size={22} />
      </button>
      {shots && <MomentSheet initial={shots} collectionId={collectionId} onClose={() => setShots(null)} />}
    </>
  );
}
