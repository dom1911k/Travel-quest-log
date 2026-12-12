import { useEffect, useState } from 'react';
import { BookOpenText, FileDown, FileUp, FolderOpen, Images, ShieldCheck } from 'lucide-react';
import type { Nav } from '../App';
import { Button, Card, Screen } from '../components/ui';
import { importWeb } from '../lib/db';
import { parseBackup } from '../lib/backup';
import { Guard, isNative, type BackupInfo } from '../lib/guard';
import { autoBackup, whenText } from '../lib/autoBackup';
import { useDataActions } from '../lib/useTripBook';
import { useAlbum } from '../lib/useAlbum';
import { ask } from '../components/Confirm';

export function DataScreen({ nav }: { nav: Nav }) {
  const [backups, setBackups] = useState<BackupInfo | null>(null);
  const album = useAlbum();
  const { busy, setBusy, msg, setMsg, tripBook, exportZip } = useDataActions(album);

  useEffect(() => {
    void Guard.getBackups().then(setBackups).catch(() => undefined);
  }, []);

  const backupNow = async () => {
    setBusy('Backing up…');
    setMsg(null);
    try {
      const r = await autoBackup('now');
      if (r) setBackups(r);
      setMsg(r?.written ? `Saved ${r.written} in ${r.folder}.` : 'Backed up.');
    } catch (e) {
      setMsg(`The backup failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
    }
  };

  const doExport = (zip: boolean) => exportZip(zip);

  const doImport = async (backupsFolder = false) => {
    setMsg(null);
    try {
      const picked = await Guard.pickImport({ backups: backupsFolder });
      if (picked.cancelled || !picked.text) return;
      await restore(picked.text, picked.photos ?? 0);
    } catch (e) {
      setMsg(`Could not import: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
    }
  };

  const restoreFile = async (uri: string) => {
    setMsg(null);
    try {
      const r = await Guard.readBackup({ uri });
      await restore(r.text, r.photos);
    } catch (e) {
      setMsg(`Could not restore: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
    }
  };

  const restore = async (text: string, photos: number) => {
    const b = parseBackup(text);
    const when = new Date(b.exportedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
    const ok = await ask({
      title: `Restore the backup from ${when}?`,
      text: (
        <>
          {b.web.quests.length} quests, {b.web.days.length} days, {b.web.photos ? `${b.web.photos.length} photos` : `${b.web.moments?.length ?? 0} moments`} and {b.web.omiyage.length} omiyage
          replace what's here now. Guard settings are merged; anything that loosens the guard waits 24 hours as usual.
        </>
      ),
      action: 'Restore',
      danger: true,
    });
    if (!ok) return;
    setBusy('Restoring…');
    await importWeb(b.web);
    const n = b.native ? await Guard.importNative({ data: b.native }) : null;
    // Thumbnails for the photos that came back with a zip.
    if (photos) await Guard.makeThumbs().catch(() => undefined);
    setMsg(
      [
        'Restored.',
        photos ? `${photos} photos put back.` : '',
        n?.logAdded ? `${n.logAdded} guard log entries added.` : '',
        n?.delayed ? 'Some guard changes are waiting 24 hours (see Escape protection).' : '',
      ]
        .filter(Boolean)
        .join(' '),
    );
  };

  return (
    <Screen title="Export and import" subtitle="Everything: quests, notes, days, omiyage, the guard's settings and its log." onBack={nav.back}>
      {!isNative && (
        <Card>
          <p className="text-ink-soft">In a browser, export downloads a file; import only works in the app.</p>
        </Card>
      )}
      <Card className="space-y-3">
        <div className="flex items-start gap-3">
          <ShieldCheck size={22} className="mt-0.5 shrink-0 text-matcha" />
          <div className="min-w-0">
            <h3 className="text-[17px]">Daily backup</h3>
            <p className="text-[14px] text-ink-soft">
              {backups?.lastAt ? `Last backup: ${whenText(backups.lastAt)}` : 'No backup yet.'}
              {backups?.lastError ? ` The last try failed: ${backups.lastError}` : ''}
            </p>
          </div>
        </div>
        <p className="text-[14px] text-ink-soft">
          Once a day, everything but the photos goes to {backups?.folder ?? 'Documents/Japan Quest/Backups'}, outside the app, so it survives
          even an uninstall. The last 7 are kept. Camera photos are in the gallery already.
        </p>
        <Button kind="outline" className="w-full" disabled={!!busy} onClick={() => void backupNow()}>
          <ShieldCheck size={18} /> Back up now
        </Button>
      </Card>
      <Card className="space-y-3">
        <h3 className="text-[17px]">Export</h3>
        <Button className="w-full" disabled={!!busy} onClick={() => void doExport(false)}>
          <FileDown size={18} /> Export data (JSON)
        </Button>
        <Button kind="outline" className="w-full" disabled={!!busy} onClick={() => void doExport(true)}>
          <Images size={18} /> Export with photos (zip)
        </Button>
        <p className="text-[14px] text-ink-soft">The JSON refers to photos by name; the zip carries them along.</p>
      </Card>
      <Card className="space-y-3">
        <h3 className="text-[17px]">Trip book</h3>
        <p className="text-[14px] text-ink-soft">
          A quiet photo book: a cover, one chapter per stay with its days, photos, lines and notes, and the collections at the end. Save it
          as a PDF, or share it as a zip (a web page with its images).
        </p>
        <Button kind="outline" className="w-full" disabled={!!busy || !album} onClick={() => void tripBook()}>
          <BookOpenText size={18} /> Make the trip book
        </Button>
      </Card>
      <Card className="space-y-3">
        <h3 className="text-[17px]">Import</h3>
        {!!backups?.files.length && (
          <div className="-mx-1">
            <p className="px-1 pb-1 text-[13px] font-bold tracking-wider text-ink-faint">DAILY BACKUPS</p>
            {backups.files.map((f) => (
              <button
                key={f.uri}
                disabled={!!busy}
                onClick={() => void restoreFile(f.uri)}
                className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-1 text-left active:bg-line/50 disabled:opacity-40"
              >
                <span className="text-[15px]">{whenText(f.at)}</span>
                <span className="text-[13px] text-ink-faint">{Math.max(1, Math.round(f.bytes / 1024))} KB</span>
              </button>
            ))}
          </div>
        )}
        {backups && !backups.files.length && (
          <p className="text-[15px]">
            No backups found on this phone. After a reinstall Android hides the old ones from the app until you pick one: they're in{' '}
            {backups.folder ?? 'Documents/Japan Quest/Backups'}.
          </p>
        )}
        <Button kind={backups && !backups.files.length ? 'primary' : 'outline'} className="w-full" disabled={!!busy} onClick={() => void doImport(true)}>
          <FolderOpen size={18} /> Find a backup file…
        </Button>
        <Button kind="quiet" className="w-full" disabled={!!busy} onClick={() => void doImport()}>
          <FileUp size={18} /> Restore from a .json or .zip elsewhere
        </Button>
        <p className="text-[14px] text-ink-soft">
          Replaces the trip data on this phone. You'll be asked first.
        </p>
      </Card>
      {(busy || msg) && (
        <Card className="bg-indigo-soft/60">
          <p className="text-[15px]">{busy ?? msg}</p>
        </Card>
      )}
    </Screen>
  );
}
