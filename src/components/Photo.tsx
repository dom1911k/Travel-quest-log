import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus } from 'lucide-react';
import { photoSrc, savePhoto } from '../lib/photos';

/** Shows a stored photo (a path in app storage, or a data URL in the browser). */
export function PhotoThumb({ path, className = '' }: { path: string; className?: string }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let live = true;
    void photoSrc(path).then((s) => live && setSrc(s)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [path]);
  return src ? <img src={src} alt="" className={`object-cover ${className}`} /> : <div className={`bg-line ${className}`} />;
}

/** "Camera" and "Gallery" buttons; hands back the saved photo's path. */
export function PhotoPicker({ onPicked, label = 'Add a photo' }: { onPicked: (path: string) => void; label?: string }) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const take = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    setBusy(true);
    try {
      onPicked(await savePhoto(f));
    } catch (e) {
      alert(`Could not save the photo: ${String(e)}`);
    } finally {
      setBusy(false);
      if (camera.current) camera.current.value = '';
      if (gallery.current) gallery.current.value = '';
    }
  };

  return (
    <div>
      <p className="mb-2 text-[14px] text-ink-soft">{busy ? 'Saving the photo…' : label}</p>
      <div className="flex gap-2">
        <button disabled={busy} onClick={() => camera.current?.click()} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-line text-[15px] font-semibold text-indigo active:bg-indigo-soft disabled:opacity-40">
          <Camera size={19} /> Camera
        </button>
        <button disabled={busy} onClick={() => gallery.current?.click()} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-line text-[15px] font-semibold text-indigo active:bg-indigo-soft disabled:opacity-40">
          <ImagePlus size={19} /> Gallery
        </button>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void take(e.target.files)} />
      <input ref={gallery} type="file" accept="image/*" hidden onChange={(e) => void take(e.target.files)} />
    </div>
  );
}
