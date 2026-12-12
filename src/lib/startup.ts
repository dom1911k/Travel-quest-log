import { App as CapApp } from '@capacitor/app';
import { autoBackup } from './autoBackup';
import { toast } from '../components/Toast';
import { getMeta, setMeta } from './db';
import { logError } from './errors';
import { Guard, isNative } from './guard';
import { migratePhotos, prePhotosBackup } from './migratePhotos';
import { recoverPhotos } from './recover';

let migrating: Promise<unknown> | undefined;
/** The album update (round 6): once per app start, before anything else adds photos. */
const migrated = () =>
  (migrating ??= migratePhotos({
    backup: prePhotosBackup,
    notify: (text) => toast(text, 8000),
    log: (e) => logError('error', e, 'photos migration'),
  }));
const recover = () => migrated().then(() => recoverPhotos());

/** Once per app start: update the album, keep storage, rescue camera shots, make missing thumbnails, back up if due. */
export function runStartup() {
  // Called from App's mount effect; returns the cleanup.
  void navigator.storage?.persist?.().catch(() => undefined);
  void migrated();
  if (!isNative) return () => undefined;
  void (async () => {
    await recover();
    if (!(await getMeta('thumbsMade', false))) {
      await Guard.makeThumbs().then(() => setMeta('thumbsMade', true)).catch(() => undefined);
    }
    await autoBackup('open').catch((e) => console.error('Backup failed', e));
  })();
  const subs = [
    Guard.addListener('photosRecovered', () => void recover()),
    CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        void recover();
        void autoBackup('open').catch(() => undefined);
      } else void autoBackup('snapshot').catch(() => undefined);
    }),
  ];
  return () => subs.forEach((s) => void s.then((x) => x.remove()));
}
