import { useState } from 'react';
import { Camera, ChevronRight, ImagePlus } from 'lucide-react';
import type { Nav } from '../App';
import { Screen, Skeleton } from '../components/ui';
import { PhotoThumb } from '../components/Photo';
import { openViewerAt } from '../components/PhotoViewer';
import { MomentSheet } from '../components/Moment';
import { pickPhotos, takePhoto, type Shot } from '../lib/photos';
import { useAlbum, type Album } from '../lib/useAlbum';
import { cityName, type Collection } from '../lib/trip';
import type { AlbumPhoto } from '../lib/album';

const photosOf = (album: Album, id: string): AlbumPhoto[] => album.photos.filter((p) => p.collectionId === id).reverse();

/** A collection's photos, each with its city. Grows; never counts. */
function Grid({ photos }: { photos: AlbumPhoto[] }) {
  return (
    <div className="grid grid-cols-3 gap-1">
      {photos.map((p) => (
        <button key={`${p.path}-${p.at}`} onClick={() => openViewerAt(photos, p.path)} className="relative block overflow-hidden rounded-lg">
          <PhotoThumb path={p.path} className="aspect-square w-full" />
          {p.city && (
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-sumi/60 to-transparent px-1.5 pt-4 pb-1 text-left text-[11px] font-semibold text-shiro">
              {cityName(p.city)}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

/** Camera or gallery; either makes a moment that belongs to the collection. */
function AddButtons({ c, label }: { c: Collection; label?: string }) {
  const [shots, setShots] = useState<Shot[] | null>(null);
  const btn = 'flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-indigo/40 text-[15px] font-semibold text-indigo active:bg-indigo-soft';
  return (
    <div>
      {label && <p className="mb-2 text-[14px] text-ink-soft">{label}</p>}
      <div className="flex gap-2">
        <button className={btn} onClick={() => void takePhoto().then((s) => s && setShots([s]))}>
          <Camera size={19} /> Camera
        </button>
        <button className={btn} onClick={() => void pickPhotos(6).then((s) => s.length && setShots(s))}>
          <ImagePlus size={19} /> Gallery
        </button>
      </div>
      {shots && <MomentSheet initial={shots} collectionId={c.id} onClose={() => setShots(null)} />}
    </div>
  );
}

/** Album → Collections, and the Quests list's Collections row. */
export function CollectionsList({ album, nav }: { album: Album; nav: Nav }) {
  if (!album.collections.length) return <p className="px-1 py-6 text-center text-[15px] text-ink-soft">No collections in the quests file yet.</p>;
  return (
    <div className="space-y-5">
      {album.collections.map((c) => {
        const photos = photosOf(album, c.id);
        return (
          <section key={c.id} className="rounded-2xl border border-line bg-paper p-4">
            <button onClick={() => nav.open('collection', { id: c.id })} className="mb-3 flex w-full items-start gap-2 text-left">
              <span className="min-w-0 flex-1">
                <span className="block font-display text-[19px] leading-snug">{c.title}</span>
                {c.titleJa && <span className="block text-[13px] text-ink-faint">{c.titleJa}</span>}
              </span>
              <ChevronRight size={20} className="mt-1 text-ink-faint" />
            </button>
            {photos.length ? <Grid photos={photos.slice(0, 9)} /> : <p className="mb-3 text-[15px] leading-relaxed text-ink-soft">{c.why}</p>}
            {!photos.length && <AddButtons c={c} />}
          </section>
        );
      })}
    </div>
  );
}

export function CollectionsScreen({ nav }: { nav: Nav }) {
  const album = useAlbum();
  return (
    <Screen title="Collections" onBack={nav.back}>
      {album && <CollectionsList album={album} nav={nav} />}
    </Screen>
  );
}

export function CollectionScreen({ nav, id }: { nav: Nav; id: string }) {
  const album = useAlbum();
  const c = album?.collections.find((x) => x.id === id);
  if (!album || !c) return <Screen title="" onBack={nav.back}><Skeleton /></Screen>;
  const photos = photosOf(album, c.id);
  return (
    <Screen title={c.title} subtitle={c.titleJa} onBack={nav.back}>
      {photos.length === 0 && <p className="px-1 text-[16px] leading-relaxed text-ink">{c.why}</p>}
      <AddButtons c={c} label={c.prompt} />
      {photos.length > 0 && <Grid photos={photos} />}
    </Screen>
  );
}
