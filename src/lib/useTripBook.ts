import { useState } from 'react';
import { Guard } from './guard';
import { bookFonts, bookHtml } from './tripbook';
import { exportWeb } from './db';
import { backupName, type Backup } from './backup';
import type { Album } from './useAlbum';

/** Lays out the trip book and opens it to save as a PDF. `onBusy` gets progress lines, then null. */
export async function makeTripBook(album: Album, onBusy: (line: string | null) => void): Promise<void> {
  onBusy('Laying out the trip book…');
  const sub = Guard.addListener('tripBookProgress', ({ done, total }) => onBusy(`Preparing the photos… ${done} / ${total}`));
  try {
    // Let the busy line paint before the layout work starts.
    await new Promise((r) => setTimeout(r, 30));
    await Guard.openTripBook(bookHtml(album, await bookFonts()));
  } finally {
    void sub.then((x) => x.remove());
    onBusy(null);
  }
}

/** Exports everything (with the photos as a zip) to the share sheet. Returns the line to show. */
export async function exportAll(zip: boolean): Promise<string> {
  const [web, native, status] = await Promise.all([exportWeb(), Guard.exportNative(), Guard.getStatus()]);
  const b: Backup = { app: 'japan-quest', format: 1, exportedAt: Date.now(), appVersion: status.version, web, native };
  const r = await Guard.shareExport({ name: backupName(new Date(), zip), text: JSON.stringify(b), zip });
  return `Ready (${(r.bytes / 1024 / 1024).toFixed(1)} MB). Save it to Drive or Files, or send it to yourself.`;
}

/** Busy and message lines for screens that make the trip book or export. */
export function useDataActions(album: Album | undefined) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const tripBook = async (): Promise<boolean> => {
    if (!album) return false;
    setMsg(null);
    try {
      await makeTripBook(album, setBusy);
      return true;
    } catch (e) {
      setMsg(`The trip book didn't open: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  };
  const exportZip = async (zip: boolean): Promise<boolean> => {
    setBusy(zip ? 'Packing the photos…' : 'Exporting…');
    setMsg(null);
    try {
      setMsg(await exportAll(zip));
      return true;
    } catch (e) {
      setMsg(`Export failed: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { busy, setBusy, msg, setMsg, tripBook, exportZip };
}
