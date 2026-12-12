import { useRef, useState } from 'react';
import { Camera, ImagePlus } from 'lucide-react';
import { PhotoThumb } from './Photo';
import { Sheet } from './Sheet';
import { toast } from './Toast';
import { MAX_PHOTOS, makeCover } from '../lib/album';
import { pickPhotos, takePhoto } from '../lib/photos';

/** Fires `onLong` after a press of ~0.45 s; a plain tap fires `onTap`. */
export function usePress(onTap: () => void, onLong?: () => void) {
  const timer = useRef<number | undefined>(undefined);
  const long = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const cancel = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  };
  return {
    onPointerDown: (e: React.PointerEvent) => {
      long.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      if (!onLong) return;
      timer.current = window.setTimeout(() => {
        long.current = true;
        navigator.vibrate?.(10);
        onLong();
      }, 450);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onClick: () => {
      if (!long.current) onTap();
    },
  };
}

function Thumb({ path, cover, onTap, onLong, className }: { path: string; cover: boolean; onTap: () => void; onLong?: () => void; className: string }) {
  const press = usePress(onTap, onLong);
  return (
    <button {...press} className={`relative block select-none overflow-hidden rounded-xl ${className}`} style={{ WebkitTouchCallout: 'none' }}>
      <PhotoThumb path={path} className="h-full w-full" />
      {cover && onLong && <span className="absolute bottom-1.5 left-1.5 rounded-full bg-sumi/60 px-2 py-0.5 text-[11px] font-semibold text-shiro">Cover</span>}
    </button>
  );
}

/**
 * Up to six photos, the first one large (the cover). Tap opens the viewer; with `onChange`, a
 * long press offers "Make cover" and "Remove", and Camera / Gallery add more.
 */
export function PhotoStrip({
  photos,
  onChange,
  onOpen,
  addLabel = 'Add photos',
  removeLabel = 'Remove from here',
  removeNote = 'Removing only takes it out of the app. A copy the camera saved stays in your gallery.',
  noCover = false,
}: {
  photos: string[];
  onChange?: (photos: string[]) => void;
  onOpen?: (index: number) => void;
  addLabel?: string;
  removeLabel?: string;
  removeNote?: string;
  /** The order isn't kept (a quest's photos are in time order): no "Make it the cover". */
  noCover?: boolean;
}) {
  const [menu, setMenu] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const room = MAX_PHOTOS - photos.length;

  const add = async (camera: boolean) => {
    if (!onChange) return;
    setBusy(true);
    try {
      const shots = camera ? [await takePhoto()].filter((s) => !!s) : await pickPhotos(room);
      if (shots.length) onChange([...photos, ...shots.map((s) => s!.path)].slice(0, MAX_PHOTOS));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      {photos.length > 0 && (
        <div className="grid grid-cols-3 gap-1.5">
          {photos.map((p, i) => (
            <Thumb
              key={p}
              path={p}
              cover={!noCover && i === 0 && photos.length > 1}
              onTap={() => onOpen?.(i)}
              onLong={onChange ? () => setMenu(p) : undefined}
              className={i === 0 ? 'col-span-3 aspect-[4/3]' : 'aspect-square'}
            />
          ))}
        </div>
      )}
      {onChange && photos.length > 1 && (
        <p className="text-[13px] text-ink-faint">{noCover ? 'Press and hold a photo to remove it.' : 'Press and hold a photo to make it the cover or remove it.'}</p>
      )}
      {onChange && room > 0 && (
        <div>
          {photos.length === 0 && <p className="mb-2 text-[14px] text-ink-soft">{busy ? 'Saving…' : addLabel}</p>}
          <div className="flex gap-2">
            <button disabled={busy} onClick={() => void add(true)} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-line text-[15px] font-semibold text-indigo active:bg-indigo-soft disabled:opacity-40">
              <Camera size={19} /> Camera
            </button>
            <button disabled={busy} onClick={() => void add(false)} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-line text-[15px] font-semibold text-indigo active:bg-indigo-soft disabled:opacity-40">
              <ImagePlus size={19} /> Gallery
            </button>
          </div>
        </div>
      )}
      {menu && onChange && (
        <Sheet title="This photo" onClose={() => setMenu(null)}>
          <PhotoThumb path={menu} className="h-48 w-full rounded-xl" />
          {!noCover && photos[0] !== menu && (
            <button
              onClick={() => {
                onChange(makeCover(photos, menu));
                setMenu(null);
              }}
              className="flex min-h-12 w-full items-center rounded-xl px-2 text-left text-[16px] font-semibold text-indigo active:bg-indigo-soft"
            >
              Make it the cover
            </button>
          )}
          <button
            onClick={() => {
              const before = photos;
              onChange(photos.filter((p) => p !== menu));
              setMenu(null);
              toast('Photo removed', { undo: () => onChange(before) });
            }}
            className="flex min-h-12 w-full items-center rounded-xl px-2 text-left text-[16px] font-semibold text-ink-soft active:bg-line/40"
          >
            {removeLabel}
          </button>
          <p className="pb-3 text-[13px] text-ink-faint">{removeNote}</p>
        </Sheet>
      )}
    </div>
  );
}
