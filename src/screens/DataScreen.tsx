import { useState } from 'react';
import { BookOpenText, FileDown, FileUp, Images } from 'lucide-react';
import type { Nav } from '../App';
import { Button, Card, Screen } from '../components/ui';
import { exportWeb, importWeb } from '../lib/db';
import { backupName, parseBackup, type Backup } from '../lib/backup';
import { Guard, isNative } from '../lib/guard';
import { bookFonts, bookHtml } from '../lib/tripbook';
import { useAlbum } from '../lib/useAlbum';

export function DataScreen({ nav }: { nav: Nav }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const album = useAlbum();

  const tripBook = async () => {
    if (!album) return;
    setBusy('Laying out the trip book…');
    setMsg(null);
    try {
      const b = bookHtml(album, await bookFonts());
      await Guard.openTripBook(b);
    } catch (e) {
      setMsg(`The trip book didn't open: ${e instanceof Error ? e.message : String(e)}`);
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

  const doImport = async () => {
    setMsg(null);
    try {
      const picked = await Guard.pickImport();
      if (picked.cancelled || !picked.text) return;
      const b = parseBackup(picked.text);
      const when = new Date(b.exportedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
      const ok = confirm(
        `Restore the export from ${when}?\n\n` +
          `${b.web.quests.length} quests, ${b.web.days.length} days and ${b.web.omiyage.length} omiyage replace what's here now. ` +
          'Guard settings are merged; anything that loosens the guard waits 24 hours as usual.',
      );
      if (!ok) return;
      setBusy('Restoring…');
      await importWeb(b.web);
      const n = b.native ? await Guard.importNative({ data: b.native }) : null;
      setMsg(
        [
          'Restored.',
          picked.photos ? `${picked.photos} photos put back.` : '',
          n?.logAdded ? `${n.logAdded} guard log entries added.` : '',
          n?.delayed ? 'Some guard changes are waiting 24 hours (see Escape protection).' : '',
        ]
          .filter(Boolean)
          .join(' '),
      );
    } catch (e) {
      setMsg(`Could not import: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen title="Export and import" subtitle="Everything: quests, notes, days, omiyage, the guard's settings and its log." onBack={nav.back}>
      {!isNative && (
        <Card>
          <p className="text-ink-soft">In a browser, export downloads a file; import only works in the app.</p>
        </Card>
      )}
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
        <Button kind="outline" className="w-full" disabled={!!busy} onClick={() => void doImport()}>
          <FileUp size={18} /> Restore from a .json or .zip
        </Button>
        <p className="text-[14px] text-ink-soft">Replaces the trip data on this phone. You'll be asked first.</p>
      </Card>
      {(busy || msg) && (
        <Card className="bg-indigo-soft/60">
          <p className="text-[15px]">{busy ?? msg}</p>
        </Card>
      )}
    </Screen>
  );
}
