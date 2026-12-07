import { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Share2, Star, X } from 'lucide-react';
import { useBackClose } from './Sheet';
import { photoSrc, sharePhoto } from '../lib/photos';
import { db, toggleStar } from '../lib/db';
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

const WHEN = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

function Img({ path, scale, pan }: { path: string; scale: number; pan: { x: number; y: number } }) {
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
      style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`, transition: scale === 1 ? 'transform 150ms' : undefined }}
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
  return <Viewer key={s.items.map((i) => i.path).join()} state={s} onClose={close} />;
}

function Viewer({ state, onClose }: { state: { items: AlbumPhoto[]; index: number }; onClose: () => void }) {
  const [index, setIndex] = useState(state.index);
  const [dx, setDx] = useState(0);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ startX: number; startY: number; dist?: number; scale: number; pan: { x: number; y: number } } | null>(null);
  const lastTap = useRef(0);
  const item = state.items[index];
  const rec = useLiveQuery(() => db.days.get(item.day), [item.day]);
  const starred = rec?.star === item.path;

  const go = (d: number) => {
    setIndex((i) => Math.max(0, Math.min(state.items.length - 1, i + d)));
    setScale(1);
    setPan({ x: 0, y: 0 });
  };

  const down = (e: React.PointerEvent) => {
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
      else setDx(mx);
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
    if (scale === 1 && Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
    else if (g && Math.abs(e.clientX - g.startX) < 8 && Math.abs(e.clientY - g.startY) < 8) {
      const now = Date.now();
      if (now - lastTap.current < 300) {
        setScale(scale > 1 ? 1 : 2.5);
        setPan({ x: 0, y: 0 });
      }
      lastTap.current = now;
    }
    setDx(0);
  };

  const label = item.kind === 'journal' ? 'Journal page' : (item.title ?? (item.kind === 'moment' ? 'Moment' : ''));
  const where = item.city && item.city !== 'any' ? cityName(item.city) : '';
  const when = item.kind === 'journal' ? DAY.format(new Date(`${item.day}T12:00`)) : WHEN.format(new Date(item.at));

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#14120f] text-[#f4efe4] fade-in">
      <div className="pt-safe flex items-center gap-1 px-2 pb-1">
        <button onClick={onClose} aria-label="Close" className="flex h-12 w-12 items-center justify-center rounded-full active:bg-white/10">
          <X size={24} />
        </button>
        <span className="flex-1 text-center text-[13px] text-[#f4efe4]/60 tabular-nums">
          {state.items.length > 1 ? `${index + 1} / ${state.items.length}` : ''}
        </span>
        <button
          onClick={() => void toggleStar(item.day, item.path)}
          aria-label={starred ? 'Photo of the day (tap to unstar)' : 'Make it the photo of the day'}
          className="flex h-12 w-12 items-center justify-center rounded-full active:bg-white/10"
        >
          <Star size={23} className={starred ? 'fill-[#e8c36a] text-[#e8c36a]' : ''} />
        </button>
        {isNative && (
          <button onClick={() => void sharePhoto(item.path, item.caption)} aria-label="Share" className="flex h-12 w-12 items-center justify-center rounded-full active:bg-white/10">
            <Share2 size={22} />
          </button>
        )}
      </div>
      <div
        className="relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <div className="flex h-full w-full items-center justify-center" style={{ transform: `translateX(${dx}px)`, transition: dx === 0 ? 'transform 150ms' : undefined }}>
          <Img path={item.path} scale={scale} pan={pan} />
        </div>
      </div>
      <div className="pb-safe px-5 pt-3 pb-4">
        {starred && <p className="mb-1 text-[12px] font-bold tracking-wider text-[#e8c36a]">PHOTO OF THE DAY</p>}
        {item.caption && <p className="font-display text-[19px] leading-snug">{item.caption}</p>}
        <p className="mt-1 text-[14px] text-[#f4efe4]/70">{[label, where, when].filter(Boolean).join(' · ')}</p>
      </div>
    </div>
  );
}
