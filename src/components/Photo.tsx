import { useEffect, useState } from 'react';
import { Camera, ImagePlus } from 'lucide-react';
import { photoUrl, photosBase, photosBaseNow, pickPhotos, takePhoto } from '../lib/photos';

/**
 * Shows a stored photo (a path in app storage, or a data URL in the browser): its 480 px
 * thumbnail, loaded lazily, or the full copy when there is no thumbnail (or `full` is set).
 */
export function PhotoThumb({ path, className = '', full = false }: { path: string; className?: string; full?: boolean }) {
  const [base, setBase] = useState(photosBaseNow);
  const [noThumb, setNoThumb] = useState(false);
  useEffect(() => {
    if (base !== null) return;
    let live = true;
    void photosBase().then((b) => live && setBase(b)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [base]);
  useEffect(() => setNoThumb(false), [path]);
  if (base === null) return <div className={`bg-line ${className}`} />;
  return (
    <img
      src={photoUrl(base, path, !full && !noThumb)}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setNoThumb(true)}
      className={`bg-line object-cover ${className}`}
    />
  );
}

/** "Camera" and "Gallery" buttons for a single photo; hands back the saved photo's path. */
export function PhotoPicker({ onPicked, label = 'Add a photo' }: { onPicked: (path: string) => void; label?: string }) {
  const [busy, setBusy] = useState(false);

  const take = async (camera: boolean) => {
    setBusy(true);
    try {
      const shot = camera ? await takePhoto() : (await pickPhotos(1))[0];
      if (shot) onPicked(shot.path);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <p className="mb-2 text-[14px] text-ink-soft">{busy ? 'Saving the photo…' : label}</p>
      <div className="flex gap-2">
        <button disabled={busy} onClick={() => void take(true)} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-line text-[15px] font-semibold text-indigo active:bg-indigo-soft disabled:opacity-40">
          <Camera size={19} /> Camera
        </button>
        <button disabled={busy} onClick={() => void take(false)} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-line text-[15px] font-semibold text-indigo active:bg-indigo-soft disabled:opacity-40">
          <ImagePlus size={19} /> Gallery
        </button>
      </div>
    </div>
  );
}
