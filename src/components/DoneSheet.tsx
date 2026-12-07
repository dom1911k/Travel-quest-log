import { useState } from 'react';
import { X } from 'lucide-react';
import { Sheet } from './Sheet';
import { Button } from './ui';
import { PhotoPicker, PhotoThumb } from './Photo';
import { markDone } from '../lib/db';
import type { Quest } from '../lib/trip';

/** Marking a quest done: an optional one-line memory and a photo. That's it. */
export function DoneSheet({ quest, onClose }: { quest: Quest; onClose: () => void }) {
  const [note, setNote] = useState(quest.note ?? '');
  const [photo, setPhoto] = useState<string | undefined>(quest.photo);

  const save = async () => {
    await markDone(quest.id, note, photo);
    onClose();
  };

  return (
    <Sheet title="Done" onClose={onClose}>
      <p className="text-[15px] text-ink-soft">{quest.title}</p>
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="One line to remember it by (optional)"
        className="min-h-12 w-full rounded-xl border border-line bg-white px-3 text-[16px] outline-none placeholder:text-ink-faint focus:border-indigo/50"
      />
      {photo ? (
        <div className="relative">
          <PhotoThumb path={photo} className="h-48 w-full rounded-xl" />
          <button onClick={() => setPhoto(undefined)} aria-label="Remove photo" className="absolute top-2 right-2 flex h-9 w-9 items-center justify-center rounded-full bg-ink/60 text-paper">
            <X size={18} />
          </button>
        </div>
      ) : (
        <PhotoPicker onPicked={setPhoto} label="A photo (optional)" />
      )}
      <Button className="w-full" onClick={() => void save()}>
        Save
      </Button>
    </Sheet>
  );
}
