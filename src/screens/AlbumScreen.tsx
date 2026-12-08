import { useEffect, useRef, useState } from 'react';
import { CalendarDays, NotebookPen, Star } from 'lucide-react';
import type { Nav } from '../App';
import { Screen } from '../components/ui';
import { PhotoThumb } from '../components/Photo';
import { openViewerAt } from '../components/PhotoViewer';
import { CollectionsList } from './CollectionScreen';
import { firstPhotos, wall, type AlbumDay, type Chapter, type Entry } from '../lib/album';
import { useAlbum, type Album } from '../lib/useAlbum';
import { cityName, type Quest } from '../lib/trip';
import { DoneSheet } from '../components/DoneSheet';

type View = 'story' | 'wall' | 'collections';
// Remembered while the app runs, like the Quests filters.
const remembered: { view: View } = { view: 'story' };

const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const TIME = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const date = (d: string) => new Date(`${d}T12:00`);

export function range(from: string, to: string): string {
  if (from === to) return SHORT.format(date(from));
  const [a, b] = [date(from), date(to)];
  return a.getMonth() === b.getMonth() ? `${a.getDate()}–${SHORT.format(b)}` : `${SHORT.format(a)} – ${SHORT.format(b)}`;
}

export const chapterTitle = (c: { key: string; city: string }) =>
  c.key === 'before' ? 'Before Japan' : c.key === 'after' ? 'After' : cityName(c.city);

/** Everything you photographed, by stay. */
export function AlbumScreen({ nav }: { nav: Nav }) {
  const album = useAlbum();
  const [view, setViewState] = useState<View>(remembered.view);
  const setView = (v: View) => {
    remembered.view = v;
    setViewState(v);
  };
  const seg = (v: View, label: string) => (
    <button
      onClick={() => setView(v)}
      className={`min-h-10 flex-1 rounded-full text-[14px] font-semibold ${view === v ? 'bg-paper text-indigo shadow-sm' : 'text-ink-soft'}`}
    >
      {label}
    </button>
  );

  return (
    <Screen
      title="Album"
      right={
        <button onClick={() => nav.open('review')} className="mt-1 flex min-h-11 items-center gap-1.5 rounded-full px-3 text-[14px] font-semibold text-indigo active:bg-indigo-soft">
          <CalendarDays size={17} /> This week
        </button>
      }
    >
      <div className="flex gap-1 rounded-full bg-line/60 p-1">
        {seg('story', 'Story')}
        {seg('wall', 'Wall')}
        {seg('collections', 'Collections')}
      </div>
      {!album ? null : view === 'collections' ? (
        <CollectionsList album={album} nav={nav} />
      ) : view === 'wall' ? (
        <Wall album={album} />
      ) : (
        <Story album={album} nav={nav} />
      )}
    </Screen>
  );
}

function Empty({ album }: { album: Album }) {
  const current = album.chapters.find((c) => c.current);
  const first = album.trip.itinerary[0];
  const city = cityName(current?.city ?? first?.city ?? 'tokyo');
  return (
    <div className="px-2 py-10 text-center">
      <p className="font-display text-[22px] text-ink">Your first photo will start the {city} chapter.</p>
      <p className="mt-2 text-[15px] text-ink-soft">Tap the camera on Today for a moment, or add photos when you finish a quest.</p>
    </div>
  );
}

function Story({ album, nav }: { album: Album; nav: Nav }) {
  const chs = [...album.chapters].reverse(); // the stay you're in first
  if (!album.photos.length && !album.quests.some((q) => q.status === 'done')) return <Empty album={album} />;
  return (
    <div className="space-y-8">
      {chs.map((c) => (
        <ChapterView key={c.key} c={c} album={album} nav={nav} />
      ))}
    </div>
  );
}

function ChapterView({ c, album, nav }: { c: Chapter; album: Album; nav: Nav }) {
  const days = [...c.days].reverse();
  return (
    <section className="space-y-4">
      <div className="overflow-hidden rounded-3xl border border-line bg-paper">
        {c.cover && (
          <button className="block w-full" onClick={() => openViewerAt(album.photos.filter((p) => p.day >= c.from && p.day <= c.to), c.cover!)}>
            <PhotoThumb path={c.cover} className="aspect-[16/10] w-full" />
          </button>
        )}
        <div className="px-4 py-3">
          <h2 className="text-[26px] leading-tight">{chapterTitle(c)}</h2>
          <p className="text-[14px] text-ink-soft">
            {range(c.from, c.to)}
            {c.facts ? ` · ${c.facts}` : ''}
          </p>
        </div>
      </div>
      {days.length === 0 && (
        <p className="px-2 text-center font-display text-[18px] text-ink-soft">Your first photo will start the {chapterTitle(c)} chapter.</p>
      )}
      {days.map((d) => (
        <DayView key={d.day} d={d} album={album} nav={nav} />
      ))}
    </section>
  );
}

function DayView({ d, album, nav }: { d: AlbumDay; album: Album; nav: Nav }) {
  const big = d.star ?? d.photos[0]?.path;
  const open = (path: string) => openViewerAt(d.photos, path);
  return (
    <div className="space-y-2.5">
      <p className="px-1 text-[13px] font-bold tracking-wider text-ink-faint">{DAY.format(date(d.day)).toUpperCase()}</p>
      {big && (
        <button className="relative block w-full overflow-hidden rounded-2xl" onClick={() => open(big)}>
          <PhotoThumb path={big} className="aspect-[4/3] w-full" />
          {d.star && (
            <span className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-sumi/55 px-2 py-0.5 text-[12px] font-semibold text-shiro">
              <Star size={12} className="fill-[#e8c36a] text-[#e8c36a]" /> Photo of the day
            </span>
          )}
        </button>
      )}
      <div className="space-y-2">
        {d.entries.map((e, i) => (
          <EntryView key={i} e={e} open={open} nav={nav} album={album} />
        ))}
      </div>
    </div>
  );
}

function Thumbs({ paths, open }: { paths: string[]; open: (p: string) => void }) {
  if (!paths.length) return null;
  return (
    <div className="mt-2 grid grid-cols-4 gap-1">
      {paths.map((p) => (
        <button key={p} onClick={() => open(p)} className="overflow-hidden rounded-lg">
          <PhotoThumb path={p} className="aspect-square w-full" />
        </button>
      ))}
    </div>
  );
}

function EntryView({ e, open, nav, album }: { e: Entry; open: (p: string) => void; nav: Nav; album: Album }) {
  if (e.kind === 'journal') {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-line bg-paper p-3">
        <button onClick={() => open(e.photo)} className="overflow-hidden rounded-lg">
          <PhotoThumb path={e.photo} className="h-14 w-14" />
        </button>
        <span className="flex items-center gap-2 text-[15px] text-ink-soft">
          <NotebookPen size={16} /> Journal page
        </span>
      </div>
    );
  }
  if (e.kind === 'quest') return <QuestEntry q={e.quest} at={e.at} open={open} nav={nav} />;
  const m = e.moment;
  const linked = (m.questId && album.quests.find((q) => q.id === m.questId)?.title) || (m.collectionId && album.collections.find((c) => c.id === m.collectionId)?.title);
  return (
    <div className="rounded-2xl border border-line bg-paper p-3">
      {m.text && <p className="font-display text-[17px] leading-snug">{m.text}</p>}
      <p className="text-[12px] text-ink-faint">
        {linked ? `${linked} · ` : ''}
        {TIME.format(new Date(m.at))}
      </p>
      <Thumbs paths={m.photos} open={open} />
    </div>
  );
}

function QuestEntry({ q, at, open, nav }: { q: Quest; at: number; open: (p: string) => void; nav: Nav }) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="rounded-2xl border border-line bg-paper p-3">
      <button onClick={() => nav.open('quest', { id: q.id })} className="block w-full text-left">
        <span className="block font-display text-[17px] leading-snug">{q.title}</span>
        {q.note && <span className="mt-0.5 block text-[15px] text-ink-soft">“{q.note}”</span>}
        <span className="mt-0.5 block text-[12px] text-ink-faint">Quest · {TIME.format(new Date(at))}</span>
      </button>
      <Thumbs paths={q.photos ?? []} open={open} />
      {!q.note && (
        <button onClick={() => setEditing(true)} className="mt-1 -ml-1 min-h-10 rounded-lg px-1 text-[14px] font-semibold text-indigo active:bg-indigo-soft">
          Add a line
        </button>
      )}
      {editing && <DoneSheet quest={q} onClose={() => setEditing(false)} />}
    </div>
  );
}

/** The wall grows by this many photos as you scroll, so hundreds of photos stay light. */
const WALL_PAGE = 60;

function Wall({ album }: { album: Album }) {
  const groups = wall(album.trip, album.photos);
  const [shown, setShown] = useState(WALL_PAGE);
  const more = useRef<HTMLDivElement>(null);
  const total = album.photos.length;
  useEffect(() => {
    const el = more.current;
    if (!el || shown >= total) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setShown((n) => n + WALL_PAGE), { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [shown, total]);
  if (!groups.length) return <Empty album={album} />;
  return (
    <div className="space-y-4">
      {firstPhotos(groups, shown).map((g, i) => (
        <div key={`${g.key}-${i}`}>
          <p className="mb-1.5 px-1 text-[13px] font-bold tracking-wider text-ink-faint">{chapterTitle(g).toUpperCase()}</p>
          <div className="-mx-4 grid grid-cols-3 gap-0.5">
            {g.photos.map((p) => (
              <button key={`${p.path}-${p.at}`} onClick={() => openViewerAt(album.dayPhotos(p.day), p.path)} className="block">
                <PhotoThumb path={p.path} className="aspect-square w-full" />
              </button>
            ))}
          </div>
        </div>
      ))}
      {shown < total && <div ref={more} className="h-24" />}
    </div>
  );
}
