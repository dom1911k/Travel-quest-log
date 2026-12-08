import { useState } from 'react';
import { Camera, Check, ChevronRight } from 'lucide-react';
import type { Nav } from '../App';
import { Card } from './ui';
import { Sheet } from './Sheet';
import { PhotoPicker, PhotoThumb } from './Photo';
import { openViewer } from './PhotoViewer';
import { lightTap } from '../lib/haptics';
import { updateDay, type DayRecord } from '../lib/db';
import type { GuardState } from '../lib/guard';
import { countdown } from '../lib/format';
import type { DayInfo } from '../lib/trip';

function Mark({ on }: { on: boolean }) {
  return (
    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 ${on ? 'border-matcha bg-matcha text-paper' : 'border-line'}`}>
      {on && <Check size={17} strokeWidth={3} />}
    </span>
  );
}

/** Ticking a habit (not unticking it) gets one light tap. */
function tickFor(day: string, rec?: DayRecord) {
  return (key: 'moved' | 'journal' | 'laptopPacked') => {
    const on = !rec?.[key];
    if (on) lightTap();
    void updateDay(day, { [key]: on });
  };
}

/** The journal page: a tick, and a photo of the page. On Today, and in "This evening". */
export function JournalRow({ info, rec }: { info: DayInfo; rec?: DayRecord }) {
  const [photoOpen, setPhotoOpen] = useState(false);
  const set = (patch: Partial<DayRecord>) => void updateDay(info.day, patch);
  const tick = tickFor(info.day, rec);
  return (
    <div className="flex min-h-14 w-full items-center gap-3 text-left">
      <button className="flex flex-1 items-center gap-3 self-stretch text-left" onClick={() => tick('journal')}>
        <Mark on={!!rec?.journal} />
        <span className="flex-1 text-[16px]">Journal page</span>
      </button>
      <button onClick={() => setPhotoOpen(true)} aria-label="Photo of the page" className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-lg text-ink-faint active:bg-line/60">
        {rec?.journalPhoto ? <PhotoThumb path={rec.journalPhoto} className="h-10 w-10 rounded-lg" /> : <Camera size={20} />}
      </button>
      {photoOpen && (
        <Sheet title="Journal page" onClose={() => setPhotoOpen(false)}>
          {rec?.journalPhoto && (
            <button
              className="block w-full"
              onClick={() => openViewer([{ path: rec.journalPhoto!, day: info.day, at: rec.journalAt ?? Date.now(), city: info.city, kind: 'journal' }], 0)}
            >
              <PhotoThumb path={rec.journalPhoto} className="h-64 w-full rounded-xl" />
            </button>
          )}
          <PhotoPicker
            label={rec?.journalPhoto ? 'Replace the photo' : 'A photo of today’s page, kept in the app'}
            onPicked={(p) => {
              set({ journalPhoto: p, journalAt: Date.now(), journal: true });
              setPhotoOpen(false);
            }}
          />
        </Sheet>
      )}
    </div>
  );
}

/** Four quiet checkmarks. No streaks, no "missed": unchecked just looks empty. */
export function HabitStrip({ info, rec, guard, now, nav, hideJournal = false }: { info: DayInfo; rec?: DayRecord; guard: GuardState | null; now: number; nav: Nav; hideJournal?: boolean }) {
  const tick = tickFor(info.day, rec);
  const sit = guard?.sit;
  const timer = guard?.timer;

  const row = 'flex min-h-14 w-full items-center gap-3 text-left';
  return (
    <Card className="divide-y divide-line py-1">
      <button className={row} onClick={() => !sit?.sat && nav.open('sit')}>
        <Mark on={!!sit?.sat} />
        <span className="min-w-0 flex-1">
          <span className="block text-[16px]">Sat</span>
          <span className="block text-[13px] leading-snug text-ink-faint">
            {sit?.sat
              ? sit.detail
              : timer?.running
                ? `Timer: ${countdown(timer.endsAt - now)} left`
                : sit
                  ? `${Math.floor(sit.autoMs / 60_000)} of ${Math.round(sit.thresholdMs / 60_000)} min so far`
                  : ''}
          </span>
        </span>
        {!sit?.sat && (
          <span className="flex shrink-0 items-center text-[14px] font-semibold text-indigo">
            Start a sit <ChevronRight size={18} />
          </span>
        )}
      </button>

      <button className={row} onClick={() => tick('moved')}>
        <Mark on={!!rec?.moved} />
        <span className="flex-1 text-[16px]">Moved 15 min</span>
      </button>

      {!hideJournal && <JournalRow info={info} rec={rec} />}

      {!info.workday && (
        <button className={row} onClick={() => tick('laptopPacked')}>
          <Mark on={!!rec?.laptopPacked} />
          <span className="flex-1 text-[16px]">Laptop stayed packed</span>
        </button>
      )}

    </Card>
  );
}
