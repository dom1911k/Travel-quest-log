import { useEffect, useRef, useState } from 'react';
import { CalendarDays, NotebookPen, Star } from 'lucide-react';
import type { Nav } from '../App';
import { Screen, Skeleton } from '../components/ui';
import { PhotoThumb } from '../components/Photo';
import { openViewerAt } from '../components/PhotoViewer';
import { CollectionsList } from './CollectionScreen';
import { chapterOrder, firstPhotos, quietRuns, quietStays, wall, type AlbumDay, type Chapter, type Entry, type Moment, type QuietRun, type QuietStay } from '../lib/album';
import { useAlbum, type Album } from '../lib/useAlbum';
import { cityName, type Quest } from '../lib/trip';
import { DoneSheet } from '../components/DoneSheet';
import { MomentSheet } from '../components/Moment';
import { GalleryButton } from '../components/Moment';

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
        <div className="mt-1 flex items-center gap-1">
          <button onClick={() => nav.open('review')} className="flex min-h-11 items-center gap-1.5 rounded-full px-3 text-[14px] font-semibold text-indigo active:bg-indigo-soft">
            <CalendarDays size={17} /> This week
          </button>
          <GalleryButton />
        </div>
      }
    >
      <div className="flex gap-1 rounded-full bg-line/60 p-1">
        {seg('story', 'Story')}
        {seg('wall', 'Wall')}
        {seg('collections', 'Collections')}
      </div>
      {!album ? <Skeleton blocks={['h-64', 'h-40']} /> : view === 'collections' ? (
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
  const today = album.today;
  // The stay you're in first, newest to oldest; stays that passed with nothing saved are one line.
  const rows: (Chapter | QuietStay)[] = [...album.chapters, ...quietStays(album.trip, today, album.chapters)].sort(
    (a, b) => chapterOrder(b.key) - chapterOrder(a.key),
  );
  // Quiet stays next to each other share one block.
  const groups: (Chapter | QuietStay[])[] = [];
  for (const r of rows) {
    const last = groups[groups.length - 1];
    if ('days' in r) groups.push(r);
    else if (Array.isArray(last)) last.push(r);
    else groups.push([r]);
  }
  const refs = useRef(new Map<string, { section: HTMLElement | null; card: HTMLElement | null }>());
  const [sticky, setSticky] = useState<Chapter>();
  const empty = !album.photos.length && !album.quests.some((q) => q.status === 'done');

  // Land on today's chapter: it's first unless something is dated later.
  useEffect(() => {
    const current = album.chapters.find((c) => c.current);
    const el = current && refs.current.get(current.key)?.section;
    if (el && window.scrollY < 10 && rows[0]?.key !== current.key) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 12);
    // Only on arrival.
  }, []);

  // Once a chapter's card has scrolled away, its name stays at the top.
  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      let found: Chapter | undefined;
      for (const c of album.chapters) {
        const r = refs.current.get(c.key);
        if (!r?.section || !r.card) continue;
        const sec = r.section.getBoundingClientRect();
        if (sec.top < 60 && sec.bottom > 60 && r.card.getBoundingClientRect().bottom < 0) found = c;
      }
      setSticky((old) => (old?.key === found?.key ? old : found));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    check();
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [album.chapters]);

  if (empty) return <Empty album={album} />;
  return (
    <div className="space-y-8">
      {sticky && (
        <div className="pt-safe fixed inset-x-0 top-0 z-30 border-b border-line bg-washi/95 backdrop-blur-sm fade-in">
          <div className="mx-auto flex max-w-xl items-baseline gap-2 px-5 pb-2">
            <span className="font-display text-[19px]">{chapterTitle(sticky)}</span>
            <span className="text-[14px] text-ink-soft">{range(sticky.from, sticky.to)}</span>
          </div>
        </div>
      )}
      {groups.map((g) =>
        'days' in g ? (
          <ChapterView
            key={g.key}
            c={g}
            album={album}
            nav={nav}
            refs={(section, card) => {
              refs.current.set(g.key, { section, card });
            }}
          />
        ) : (
          <div key={g[0].key} className="space-y-1 px-2">
            {g.map((q) => (
              <p key={q.key} className="text-[15px] leading-snug text-ink-faint">
                <span className="font-display text-[17px] text-ink-soft">{cityName(q.city)}</span> · {range(q.from, q.to)} · {q.work ? 'work days' : 'nothing saved'}
              </p>
            ))}
          </div>
        ),
      )}
    </div>
  );
}

const quietLabel = (q: QuietRun) => {
  const one = q.from === q.to;
  return `${range(q.from, q.to)} · ${q.work ? (one ? 'work day' : 'work days') : one ? 'a quiet day' : 'quiet days'}`;
};

function ChapterView({ c, album, nav, refs }: { c: Chapter; album: Album; nav: Nav; refs: (section: HTMLElement | null, card: HTMLElement | null) => void }) {
  const section = useRef<HTMLElement>(null);
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    refs(section.current, card.current);
  });
  // Days with something in them, and the quiet stretches between, newest first.
  const quiet = c.key.startsWith('stay-') ? quietRuns(c.from, c.to, album.today, new Set(c.days.map((d) => d.day)), album.trip.workdays) : [];
  const items: (AlbumDay | QuietRun)[] = [...c.days, ...quiet].sort((a, b) => (('day' in a ? a.day : a.from) < ('day' in b ? b.day : b.from) ? 1 : -1));
  return (
    <section ref={section} className="space-y-4">
      <div ref={card} className="overflow-hidden rounded-3xl border border-line bg-paper">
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
      {c.days.length === 0 && (
        <p className="px-2 text-center font-display text-[18px] text-ink-soft">Your first photo will start the {chapterTitle(c)} chapter.</p>
      )}
      {items.map((d) =>
        'day' in d ? (
          <DayView key={d.day} d={d} album={album} nav={nav} />
        ) : (
          <p key={d.from} className="px-1 text-[14px] text-ink-faint">
            {quietLabel(d)}
          </p>
        ),
      )}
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
          <NotebookPen size={16} /> {e.title ?? 'Journal page'}
        </span>
      </div>
    );
  }
  if (e.kind === 'quest') return <QuestEntry q={e.quest} at={e.at} open={open} nav={nav} />;
  return <MomentEntry m={e.moment} open={open} album={album} />;
}

function MomentEntry({ m, open, album }: { m: Moment; open: (p: string) => void; album: Album }) {
  const [editing, setEditing] = useState(false);
  const linked = [m.questId && album.quests.find((q) => q.id === m.questId)?.title, m.collectionId && album.collections.find((c) => c.id === m.collectionId)?.title]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="rounded-2xl border border-line bg-paper p-3">
      <button onClick={() => setEditing(true)} className="block w-full text-left" aria-label="Edit this moment">
        {m.text && <span className="block font-display text-[17px] leading-snug">{m.text}</span>}
        <span className="block text-[12px] text-ink-faint">
          {linked ? `${linked} · ` : ''}
          {TIME.format(new Date(m.at))}
        </span>
      </button>
      <Thumbs paths={m.photos} open={open} />
      {!m.text && (
        <button onClick={() => setEditing(true)} className="mt-1 -ml-1 min-h-10 rounded-lg px-1 text-[14px] font-semibold text-indigo active:bg-indigo-soft">
          Add a line
        </button>
      )}
      {editing && <MomentSheet moment={m} onClose={() => setEditing(false)} />}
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
