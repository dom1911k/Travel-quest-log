import { db, getMeta } from './db';
import { Guard, isNative } from './guard';
import { cityForDay, rowsFor } from './photoRows';
import type { Trip } from './trip';
import { toast } from '../components/Toast';

let running: Promise<void> | null = null;
let again = false;

/**
 * Camera shots the app never got back (Android closed it while the camera was open) are saved
 * natively; here each becomes a photo on the day it was taken.
 */
export function recoverPhotos(): Promise<void> {
  if (!isNative) return Promise.resolve();
  // A shot can arrive while a run is busy: run once more after it.
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      const { photos } = await Guard.rescuePhotos();
      if (!photos.length) return;
      const trip = await getMeta<Trip | undefined>('trip', undefined);
      const known = new Set((await db.photos.where('path').anyOf(photos.map((p) => p.path)).toArray()).map((p) => p.path));
      const fresh = photos.filter((p) => !known.has(p.path));
      if (fresh.length) {
        await db.photos.bulkAdd(rowsFor(fresh.map((p) => ({ path: p.path, takenAt: p.takenAt, source: 'recovered' as const })), {}, (d) => cityForDay(trip, d), Date.now()));
      }
      await Guard.ackRecovered({ paths: photos.map((p) => p.path) });
      if (fresh.length === 1) toast('Recovered 1 photo from the camera. It’s in the Album.', 4000);
      else if (fresh.length > 1) toast(`Recovered ${fresh.length} photos from the camera. They’re in the Album.`, 4000);
    } catch (e) {
      console.error('Photo recovery failed', e);
    } finally {
      running = null;
      if (again) {
        again = false;
        void recoverPhotos();
      }
    }
  })();
  return running;
}
