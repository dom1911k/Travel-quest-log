/** Where photo files live, and which ones are still in use. Pure, so it can be tested. */

/** An app copy in files/photos ("photos/<name>.jpg"), as opposed to a data URL in the browser. */
export const isAppPhoto = (path: string) => /^photos\/[^/]+$/.test(path) && !path.includes('..');

/** The 480 px thumbnail of an app copy: "photos/x.jpg" → "photos/thumbs/x.jpg". Anything else is its own thumbnail. */
export const thumbPath = (path: string) => (isAppPhoto(path) ? `photos/thumbs/${path.slice('photos/'.length)}` : path);

/** Every photo something still shows. */
export interface PhotoRefs {
  quests: { photos?: string[]; photo?: string }[];
  moments: { photos: string[] }[];
  days: { journalPhoto?: string; todoPhotos?: Record<string, { path: string }> }[];
}

export function referenced(r: PhotoRefs): Set<string> {
  const s = new Set<string>();
  for (const q of r.quests) {
    q.photos?.forEach((p) => s.add(p));
    if (q.photo) s.add(q.photo);
  }
  for (const m of r.moments) m.photos.forEach((p) => s.add(p));
  for (const d of r.days) {
    if (d.journalPhoto) s.add(d.journalPhoto);
    for (const p of Object.values(d.todoPhotos ?? {})) s.add(p.path);
  }
  return s;
}

/** Of `paths`, the app copies nothing shows any more: safe to delete (with their thumbnails). */
export const unreferenced = (paths: string[], r: PhotoRefs) => {
  const used = referenced(r);
  return [...new Set(paths)].filter((p) => isAppPhoto(p) && !used.has(p));
};
