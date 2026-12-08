import { db, getMeta, saveMoment } from './db';
import { Guard, isNative } from './guard';
import { referenced } from './photoPaths';
import { dayKey, dayTripOn, stayOn, type Trip } from './trip';
import { toast } from '../components/Toast';

let running: Promise<void> | null = null;
let again = false;

/**
 * Camera shots the app never got back (Android closed it while the camera was open) are saved
 * natively; here each becomes a moment on the day it was taken, without a line.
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
      const [trip, quests, moments, days] = await Promise.all([
        getMeta<Trip | undefined>('trip', undefined),
        db.quests.toArray(),
        db.moments.toArray(),
        db.days.toArray(),
      ]);
      const known = referenced({ quests, moments, days });
      const fresh = photos.filter((p) => !known.has(p.path));
      for (const p of fresh) {
        const day = dayKey(p.takenAt);
        const city = trip ? (dayTripOn(trip, day)?.city ?? stayOn(trip, day)?.city ?? '') : '';
        await saveMoment({ day, at: p.takenAt, city, photos: [p.path] });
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
