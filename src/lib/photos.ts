import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Guard, isNative } from './guard';
import { getMeta, setMeta } from './db';
import { toast } from '../components/Toast';

/** A photo now in the app's storage. */
export interface Shot {
  path: string;
  takenAt: number;
}

/** Shrinks a photo to at most `max` px on its long side, as JPEG (browser fallback). */
async function downscale(file: File, max = 1600, quality = 0.82): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return canvas.toDataURL('image/jpeg', quality);
}

/** In a desktop browser (dev): a file input, and the photo kept as a data URL. */
function browserPick(camera: boolean, multiple: boolean): Promise<Shot[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = multiple;
    if (camera) input.capture = 'environment';
    input.onchange = async () => {
      const files = [...(input.files ?? [])];
      resolve(await Promise.all(files.map(async (f) => ({ path: await downscale(f), takenAt: camera ? Date.now() : f.lastModified || Date.now() }))));
    };
    input.oncancel = () => resolve([]);
    input.click();
  });
}

/**
 * Opens the camera. The shot is kept twice: full size with its EXIF in the gallery album
 * "Japan Quest", and smaller in the app for its screens. Null if you backed out.
 */
export async function takePhoto(): Promise<Shot | null> {
  if (!isNative) return (await browserPick(true, false))[0] ?? null;
  try {
    const r = await Guard.takePhoto();
    if (r.cancelled || !r.path) return null;
    if (r.gallery === false && !(await getMeta('galleryNoticeShown', false))) {
      await setMeta('galleryNoticeShown', true);
      toast('Couldn’t save to the gallery this time. The photo is safe in the app.', 5000);
    }
    return { path: r.path, takenAt: r.takenAt ?? Date.now() };
  } catch (e) {
    toast(`The camera didn’t open: ${String(e instanceof Error ? e.message : e)}`, 4000);
    return null;
  }
}

/** Picks up to `max` photos from the gallery (app copies only; no duplicates in the gallery). */
export async function pickPhotos(max: number): Promise<Shot[]> {
  if (max <= 0) return [];
  if (!isNative) return (await browserPick(false, max > 1)).slice(0, max);
  const r = await Guard.pickPhotos({ max });
  if (r.failed) toast(`${r.failed} photo${r.failed > 1 ? 's' : ''} couldn’t be read.`, 3000);
  return r.photos;
}

/** A src for an <img>. */
export async function photoSrc(path: string): Promise<string> {
  if (path.startsWith('data:')) return path;
  const { uri } = await Filesystem.getUri({ path, directory: Directory.Data });
  return Capacitor.convertFileSrc(uri);
}

/** The Android share sheet for one photo (the app copy). */
export async function sharePhoto(path: string, text?: string) {
  if (!isNative) return;
  const { uri } = await Filesystem.getUri({ path, directory: Directory.Data });
  await Share.share({ files: [uri], text });
}
