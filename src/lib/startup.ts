import { App as CapApp } from '@capacitor/app';
import { autoBackup } from './autoBackup';
import { getMeta, setMeta } from './db';
import { Guard, isNative } from './guard';
import { recoverPhotos } from './recover';

/** Once per app start: keep storage, rescue camera shots, make missing thumbnails, back up if due. */
export function runStartup() {
  // Called from App's mount effect; returns the cleanup.
  void navigator.storage?.persist?.().catch(() => undefined);
  if (!isNative) return () => undefined;
  void (async () => {
    await recoverPhotos();
    if (!(await getMeta('thumbsMade', false))) {
      await Guard.makeThumbs().then(() => setMeta('thumbsMade', true)).catch(() => undefined);
    }
    await autoBackup('open').catch((e) => console.error('Backup failed', e));
  })();
  const subs = [
    Guard.addListener('photosRecovered', () => void recoverPhotos()),
    CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        void recoverPhotos();
        void autoBackup('open').catch(() => undefined);
      } else void autoBackup('snapshot').catch(() => undefined);
    }),
  ];
  return () => subs.forEach((s) => void s.then((x) => x.remove()));
}
