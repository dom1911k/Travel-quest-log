import { useEffect, useState } from 'react';
import { BookOpenText, FileDown, FileUp, FolderOpen, Images, ShieldCheck } from 'lucide-react';
import type { Nav } from '../App';
import { Button, Card, Screen } from '../components/ui';
import { exportWeb, importWeb } from '../lib/db';
import { backupName, parseBackup, type Backup } from '../lib/backup';
import { Guard, isNative, type BackupInfo } from '../lib/guard';
import { autoBackup, whenText } from '../lib/autoBackup';
import { bookFonts, bookHtml } from '../lib/tripbook';
import { useAlbum } from '../lib/useAlbum';
import { ask } from '../components/Confirm';

export function DataScreen({ nav }: { nav: Nav }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [backups, setBackups] = useState<BackupInfo | null>(null);
  const album = useAlbum();

  useEffect(() => {
    void Guard.getBackups().then(setBackups).catch(() => undefined);
  }, []);

  const tripBook = async () => {
    if (!album) return;
    setBusy('Laying out the trip book…');
    setMsg(null);
    const sub = Guard.addListener('tripBookProgress', ({ done, total }) => setBusy(`Preparing the photos… ${done} / ${total}`));
    try {
      // Let the busy line paint before the layout work starts.
      await new Promise((r) => setTimeout(r, 30));
      const b = bookHtml(album, await bookFonts());
      await Guard.openTripBook(b);
    } catch (e) {
      setMsg(`The trip book didn't open: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      void sub.then((x) => x.remove());
      setBusy(null);
    }
  };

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

  const doExport = async (zip: boolean) => {
    setBusy(zip ? 'Packing the photos…' : 'Exporting…');
    setMsg(null);
    try {
      const [web, native, status] = await Promise.all([exportWeb(), Guard.exportNative(), Guard.getStatus()]);
      const b: Backup = { app: 'japan-quest', format: 1, exportedAt: Date.now(), appVersion: status.version, web, native };
      const r = await Guard.shareExport({ name: backupName(new Date(), zip), text: JSON.stringify(b), zip });
      setMsg(`Ready (${(r.bytes / 1024 / 1024).toFixed(1)} MB). Save it to Drive or Files, or send it to yourself.`);
    } catch (e) {
      setMsg(`Export failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
    }
  };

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
          {b.web.quests.length} quests, {b.web.days.length} days, {b.web.moments?.length ?? 0} moments and {b.web.omiyage.length} omiyage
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
        <Button kind="outline" className="w-full" disabled={!!busy} onClick={() => void doImport(true)}>
          <FolderOpen size={18} /> Choose a backup file
        </Button>
        <Button kind="quiet" className="w-full" disabled={!!busy} onClick={() => void doImport()}>
          <FileUp size={18} /> Restore from a .json or .zip elsewhere
        </Button>
        <p className="text-[14px] text-ink-soft">
          Replaces the trip data on this phone. You'll be asked first. After a reinstall, older backups are found with “Choose a backup file”.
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
