import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Guard, isNative } from './guard';
import { getMeta, noteShot, setMeta } from './db';
import { toast } from '../components/Toast';
import { thumbPath } from './photoPaths';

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
  if (!isNative) {
    const s = (await browserPick(true, false))[0] ?? null;
    if (s) noteShot(s.path, s.takenAt, 'camera');
    return s;
  }
  try {
    const r = await Guard.takePhoto();
    if (r.cancelled || !r.path) return null;
    if (r.gallery === false && !(await getMeta('galleryNoticeShown', false))) {
      await setMeta('galleryNoticeShown', true);
      toast('Couldn’t save to the gallery this time. The photo is safe in the app.', 5000);
    }
    const shot = { path: r.path, takenAt: r.takenAt ?? Date.now() };
    noteShot(shot.path, shot.takenAt, 'camera');
    return shot;
  } catch (e) {
    toast(`The camera didn’t open: ${String(e instanceof Error ? e.message : e)}`, 4000);
    return null;
  }
}

/** Picks up to `max` photos from the gallery (app copies only; no duplicates in the gallery). */
export async function pickPhotos(max: number): Promise<Shot[]> {
  if (max <= 0) return [];
  const list = !isNative ? (await browserPick(false, max > 1)).slice(0, max) : await (async () => {
    const r = await Guard.pickPhotos({ max });
    if (r.failed) toast(`${r.failed} photo${r.failed > 1 ? 's' : ''} couldn’t be read.`, 3000);
    return r.photos;
  })();
  for (const s of list) noteShot(s.path, s.takenAt, 'gallery');
  return list;
}

// The app's files folder as a URI, looked up once: after that every src is worked out at once.
let filesBase: string | null = null;
let filesBasePromise: Promise<string> | null = null;

export function photosBase(): Promise<string> {
  if (filesBase !== null) return Promise.resolve(filesBase);
  filesBasePromise ??= (isNative ? Filesystem.getUri({ path: '', directory: Directory.Data }).then((r) => r.uri.replace(/\/+$/, '')) : Promise.resolve(''))
    .then((b) => (filesBase = b))
    .catch((e) => {
      filesBasePromise = null;
      throw e;
    });
  return filesBasePromise;
}

/** The files folder, if already known (so a thumbnail can render on the first pass). */
export const photosBaseNow = () => filesBase;

/** An <img> src for a stored photo, or its 480 px thumbnail. */
export function photoUrl(base: string, path: string, thumb = false): string {
  if (path.startsWith('data:')) return path;
  return Capacitor.convertFileSrc(`${base}/${thumb ? thumbPath(path) : path}`);
}

/** A src for an <img>, full size (the viewer). */
export async function photoSrc(path: string): Promise<string> {
  if (path.startsWith('data:')) return path;
  return photoUrl(await photosBase(), path);
}

/** The Android share sheet for one photo (the app copy). */
export async function sharePhoto(path: string, text?: string) {
  if (!isNative) return;
  const { uri } = await Filesystem.getUri({ path, directory: Directory.Data });
  await Share.share({ files: [uri], text });
}
