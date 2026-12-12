import { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Share2, Star, Trash2, X } from 'lucide-react';
import { useBackClose } from './Sheet';
import { toast } from './Toast';
import { photoSrc, sharePhoto } from '../lib/photos';
import { db, deletePhotos, toggleCover, updatePhoto } from '../lib/db';
import { isNative } from '../lib/guard';
import { cityName } from '../lib/trip';
import type { AlbumPhoto } from '../lib/album';

type State = { items: AlbumPhoto[]; index: number } | null;
const listeners = new Set<(s: State) => void>();

/** Full screen, from any photo: swipe through `items` (that day's, or a collection's). */
export function openViewer(items: AlbumPhoto[], index: number) {
  if (!items.length) return;
  listeners.forEach((l) => l({ items, index: Math.max(0, Math.min(index, items.length - 1)) }));
}

/** Opens the viewer on `path` among `items`. */
export function openViewerAt(items: AlbumPhoto[], path: string) {
  openViewer(items, Math.max(0, items.findIndex((p) => p.path === path)));
}

const CLOSE_AT = 120;
const TAP_ZOOM = 2.5;

const WHEN = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function Img({ path, scale, pan, smooth }: { path: string; scale: number; pan: { x: number; y: number }; smooth: boolean }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let live = true;
    void photoSrc(path).then((s) => live && setSrc(s));
    return () => {
      live = false;
    };
  }, [path]);
  return src ? (
    <img
      src={src}
      alt=""
      draggable={false}
      className="max-h-full max-w-full select-none object-contain"
      style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`, transition: scale === 1 || smooth ? 'transform 180ms' : undefined }}
    />
  ) : null;
}

export function PhotoViewerHost() {
  const [s, setS] = useState<State>(null);
  useEffect(() => {
    listeners.add(setS);
    return () => {
      listeners.delete(setS);
    };
  }, []);
  const close = useCallback(() => setS(null), []);
  useBackClose(close, !!s);
  if (!s) return null;
  return <Viewer key={s.items.map((i) => i.id).join()} state={s} onClose={close} />;
}

/** The caption under the photo: tap to write or edit it in place. */
function Caption({ id, caption }: { id: string; caption?: string }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(caption ?? '');
  useEffect(() => setText(caption ?? ''), [caption, id]);
  const save = () => {
    setEditing(false);
    const t = text.trim();
    if (t !== (caption ?? '')) void updatePhoto(id, { caption: t || undefined });
  };
  if (editing) {
    return (
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && save()}
        placeholder="Add a caption"
        className="w-full rounded-lg border border-white/25 bg-white/10 px-2 py-1.5 font-display text-[19px] leading-snug text-[#f4efe4] outline-none placeholder:text-[#f4efe4]/45"
      />
    );
  }
  return (
    <button onClick={() => setEditing(true)} className="block w-full text-left">
      {caption ? (
        <span className="font-display text-[19px] leading-snug">{caption}</span>
      ) : (
        <span className="text-[16px] text-[#f4efe4]/45">Add a caption</span>
      )}
    </button>
  );
}

function Viewer({ state, onClose }: { state: { items: AlbumPhoto[]; index: number }; onClose: () => void }) {
  const [items, setItems] = useState(state.items);
  const [index, setIndex] = useState(state.index);
  const [dx, setDx] = useState(0);
  const [dy, setDy] = useState(0);
  const [smooth, setSmooth] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ startX: number; startY: number; dist?: number; scale: number; pan: { x: number; y: number }; axis?: 'x' | 'y' } | null>(null);
  const lastTap = useRef(0);
  const item = items[Math.min(index, items.length - 1)];
  const rec = useLiveQuery(() => db.days.get(item.day), [item.day]);
  // The row itself, live: a caption written here shows at once.
  const row = useLiveQuery(() => db.photos.get(item.id), [item.id]);
  const caption = row ? row.caption : item.caption;
  const starred = rec?.cover === item.id;

  const remove = async () => {
    const undo = await deletePhotos([item.id]);
    const left = items.filter((p) => p.id !== item.id);
    toast('Photo deleted', { undo });
    if (!left.length) return onClose();
    setItems(left);
    setIndex((i) => Math.min(i, left.length - 1));
  };

  const go = (d: number) => {
    setIndex((i) => Math.max(0, Math.min(items.length - 1, i + d)));
    setScale(1);
    setPan({ x: 0, y: 0 });
  };

  const down = (e: React.PointerEvent) => {
    setSmooth(false);
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const ps = [...pointers.current.values()];
    gesture.current = {
      startX: e.clientX,
      startY: e.clientY,
      dist: ps.length === 2 ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) : undefined,
      scale,
      pan,
    };
  };
  const move = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const ps = [...pointers.current.values()];
    const g = gesture.current;
    if (ps.length === 2 && g.dist) {
      const d = Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y);
      setScale(Math.max(1, Math.min(4, (g.scale * d) / g.dist)));
    } else if (ps.length === 1) {
      const mx = e.clientX - g.startX;
      const my = e.clientY - g.startY;
      if (scale > 1) setPan({ x: g.pan.x + mx, y: g.pan.y + my });
      else {
        // At normal size, the first clear direction decides: sideways to swipe, down to close.
        if (!g.axis && Math.hypot(mx, my) > 10) g.axis = Math.abs(my) > Math.abs(mx) && my > 0 ? 'y' : 'x';
        if (g.axis === 'x') setDx(mx);
        else if (g.axis === 'y') setDy(Math.max(0, my));
      }
    }
  };
  const up = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (pointers.current.size > 0) {
      // One finger left after a pinch: carry on from here.
      const [p] = [...pointers.current.values()];
      gesture.current = { startX: p.x, startY: p.y, scale, pan };
      return;
    }
    gesture.current = null;
    if (scale > 1 && scale < 1.1) {
      setScale(1);
      setPan({ x: 0, y: 0 });
    }
    if (scale === 1 && g?.axis === 'y' && dy > CLOSE_AT) return onClose();
    if (scale === 1 && Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
    else if (g && Math.abs(e.clientX - g.startX) < 8 && Math.abs(e.clientY - g.startY) < 8) {
      const now = Date.now();
      if (now - lastTap.current < 300) {
        if (scale > 1) {
          setScale(1);
          setPan({ x: 0, y: 0 });
        } else {
          // Zoom in toward the tapped point: it stays under the finger.
          const r = area.current?.getBoundingClientRect();
          const cx = r ? r.left + r.width / 2 : e.clientX;
          const cy = r ? r.top + r.height / 2 : e.clientY;
          setSmooth(true);
          setScale(TAP_ZOOM);
          setPan({ x: -(TAP_ZOOM - 1) * (e.clientX - cx), y: -(TAP_ZOOM - 1) * (e.clientY - cy) });
        }
        lastTap.current = 0;
      } else lastTap.current = now;
    }
    setDx(0);
    setDy(0);
  };

  const label = item.kind === 'journal' ? (item.title ?? 'Journal page') : (item.title ?? '');
  const where = item.city && item.city !== 'any' ? cityName(item.city) : '';
  const when = WHEN.format(new Date(item.at));

  return (
    <div className="fixed inset-0 z-50 flex flex-col text-[#f4efe4] fade-in" style={{ background: `rgba(20, 18, 15, ${1 - Math.min(dy, 400) / 500})` }}>
      <div className="pt-safe flex items-center gap-1 px-2 pb-1">
        <button onClick={onClose} aria-label="Close" className="flex h-12 w-12 items-center justify-center rounded-full active:bg-white/10">
          <X size={24} />
        </button>
        <span className="flex-1" />
        <button onClick={() => void remove()} aria-label="Delete this photo" className="flex h-12 w-12 items-center justify-center rounded-full active:bg-white/10">
          <Trash2 size={21} />
        </button>
        <button
          onClick={() => row && void toggleCover(row)}
          aria-label={starred ? 'Photo of the day (tap to unstar)' : 'Make it the photo of the day'}
          className="flex h-12 w-12 items-center justify-center rounded-full active:bg-white/10"
        >
          <Star size={23} className={starred ? 'fill-[#e8c36a] text-[#e8c36a]' : ''} />
        </button>
        {isNative && (
          <button onClick={() => void sharePhoto(item.path, caption)} aria-label="Share" className="flex h-12 w-12 items-center justify-center rounded-full active:bg-white/10">
            <Share2 size={22} />
          </button>
        )}
      </div>
      <div
        ref={area}
        className="relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <div
          className="flex h-full w-full items-center justify-center"
          style={{
            transform: `translate(${dx}px, ${dy}px) scale(${1 - Math.min(dy, 400) / 1600})`,
            transition: dx === 0 && dy === 0 ? 'transform 150ms' : undefined,
          }}
        >
          <Img path={item.path} scale={scale} pan={pan} smooth={smooth} />
        </div>
        {items.length > 1 && (
          <span className="pointer-events-none absolute right-3 top-2 rounded-full bg-black/45 px-2.5 py-1 text-[13px] tabular-nums text-[#f4efe4]/85">
            {index + 1} / {items.length}
          </span>
        )}
      </div>
      <div className="pb-safe px-5 pt-3 pb-4">
        {starred && <p className="mb-1 text-[12px] font-bold tracking-wider text-[#e8c36a]">PHOTO OF THE DAY</p>}
        <Caption id={item.id} caption={caption} />
        <p className="mt-1 text-[14px] text-[#f4efe4]/70">{[label, where, when].filter(Boolean).join(' · ')}</p>
      </div>
    </div>
  );
}
