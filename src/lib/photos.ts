import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { isNative } from './guard';

/** Shrinks a camera photo to at most `max` px on its long side, as JPEG. */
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

/**
 * Saves a photo in the app's own storage and returns its path ("photos/….jpg"), which is what
 * quests and days store. In a desktop browser (dev) it returns the image as a data URL.
 */
export async function savePhoto(file: File): Promise<string> {
  const dataUrl = await downscale(file);
  if (!isNative) return dataUrl;
  const path = `photos/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}.jpg`;
  await Filesystem.writeFile({ path, data: dataUrl.slice(dataUrl.indexOf(',') + 1), directory: Directory.Data, recursive: true });
  return path;
}

/** A src for an <img>. */
export async function photoSrc(path: string): Promise<string> {
  if (path.startsWith('data:')) return path;
  const { uri } = await Filesystem.getUri({ path, directory: Directory.Data });
  return Capacitor.convertFileSrc(uri);
}
