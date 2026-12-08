import { Directory, Filesystem } from '@capacitor/filesystem';
import { isAppPhoto, thumbPath } from './photoPaths';
import { isNative } from './guard';

/** Deletes app copies and their thumbnails (never the gallery originals). */
export async function deletePhotoFiles(paths: string[]): Promise<void> {
  if (!isNative) return;
  for (const p of paths.filter(isAppPhoto)) {
    for (const f of [p, thumbPath(p)]) await Filesystem.deleteFile({ path: f, directory: Directory.Data }).catch(() => undefined);
  }
}
