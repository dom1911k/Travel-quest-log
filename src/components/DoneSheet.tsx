import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Sheet } from './Sheet';
import { Button } from './ui';
import { PhotoStrip } from './PhotoStrip';
import { CollectionChips } from './CollectionChips';
import { toast } from './Toast';
import { db, markDone, markDoneUndoable } from '../lib/db';
import { takePhoto } from '../lib/photos';
import { lightTap } from '../lib/haptics';
import type { Quest } from '../lib/trip';

/**
 * Marking a quest done: an optional one-line memory and up to six photos. For a photo quest
 * the camera opens first, then the line.
 */
export function DoneSheet({ quest, onClose }: { quest: Quest; onClose: () => void }) {
  const [note, setNote] = useState(quest.note ?? '');
  // The quest's photos: photo rows tagged with it, in time order.
  const tagged = useLiveQuery(() => db.photos.where('questId').equals(quest.id).sortBy('at'), [quest.id]);
  const [photos, setPhotos] = useState<string[] | null>(null);
  const [collection, setCollection] = useState<string | undefined>(quest.collectionId);
  const asked = useRef(false);

  useEffect(() => {
    if (tagged && photos === null) setPhotos(tagged.map((p) => p.path));
  }, [tagged, photos]);

  useEffect(() => {
    if (!tagged || asked.current || quest.category !== 'photo' || quest.status === 'done' || tagged.length > 0) return;
    asked.current = true;
    void takePhoto().then((s) => s && setPhotos((p) => [...(p ?? []), s.path]));
  }, [quest, tagged]);

  const save = async () => {
    if (photos === null) return;
    const first = quest.status !== 'done';
    const col = photos.length ? (collection ?? null) : null;
    if (first) {
      const undo = await markDoneUndoable(quest.id, note, photos, col);
      lightTap();
      toast(photos.length ? 'Done. Added to the Album' : 'Done', { undo });
    } else await markDone(quest.id, note, photos, col);
    onClose();
  };

  return (
    <Sheet title="Done" onClose={onClose}>
      <p className="text-[15px] text-ink-soft">{quest.title}</p>
      <PhotoStrip
        photos={photos ?? []}
        onChange={setPhotos}
        addLabel="Photos (optional)"
        removeLabel="Remove from this quest"
        removeNote="It stays in the Album, just not with this quest."
        noCover
      />
      {(photos?.length ?? 0) > 0 && <CollectionChips value={collection} onChange={setCollection} />}
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="One line to remember it by (optional)"
        className="min-h-12 w-full rounded-xl border border-line bg-white px-3 text-[16px] outline-none placeholder:text-ink-faint focus:border-indigo/50"
      />
      <Button className="w-full" disabled={photos === null} onClick={() => void save()}>
        Save
      </Button>
      <div className="h-2" />
    </Sheet>
  );
}
