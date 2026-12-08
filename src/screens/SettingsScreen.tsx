import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, Ban, RotateCcw, BellRing, ChevronRight, ListChecks, FileUp, Flower2, Globe, HardDriveDownload, LockKeyhole, MapPinned, NotebookText, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import type { Nav } from '../App';
import { RowButton, Screen, SectionTitle } from '../components/ui';
import { UpdateCard } from '../components/Updates';
import { Guard, type ReminderSettings } from '../lib/guard';
import { useGuardStatus } from '../lib/useGuardStatus';
import { hhmm, parseHhmm } from '../lib/format';
import { db, importSeed } from '../lib/db';
import { cityName, type Seed } from '../lib/trip';
import { useToday } from '../lib/useToday';
import { waitLeft } from '../lib/pending';
import { ask } from '../components/Confirm';
import { useRules } from '../lib/useRules';
import { lockedText } from '../lib/lock';

/** One evening notification with what's still open. Instant, not a guard rule. */
function ReminderRow() {
  const [r, setR] = useState<ReminderSettings>();
  useEffect(() => {
    void Guard.getReminder().then(setR);
  }, []);
  if (!r) return <div className="skeleton h-[74px] rounded-2xl border border-line bg-paper" />;
  const save = (o: { on?: boolean; minute?: number }) => {
    setR({ ...r, ...o });
    void Guard.setReminder(o).then(setR);
  };
  return (
    <div className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-line bg-paper px-4 py-3">
      <BellRing size={22} className="text-indigo" />
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-semibold">Evening reminder</span>
        <span className="block text-[14px] text-ink-soft">
          {!r.notificationsAllowed
            ? 'Notifications are off for Japan Quest, so it stays quiet'
            : r.on
              ? `Once, with what’s still open today. On work days at ${hhmm(Math.max(r.minute, 23 * 60 + 15))}.`
              : 'Off'}
        </span>
      </span>
      {r.on && (
        <input
          type="time"
          aria-label="Reminder time"
          value={hhmm(r.minute)}
          onChange={(e) => {
            const m = parseHhmm(e.target.value);
            if (m !== null) save({ minute: m });
          }}
          className="min-h-11 rounded-xl border border-line bg-white px-2 text-[16px] tabular-nums outline-none focus:border-indigo/50"
        />
      )}
      <input
        type="checkbox"
        role="switch"
        aria-label="Evening reminder on"
        checked={r.on}
        onChange={(e) => save({ on: e.target.checked })}
        className="h-6 w-6 accent-indigo"
      />
    </div>
  );
}

export function SettingsScreen({ nav }: { nav: Nav }) {
  const { status } = useGuardStatus();
  const [med, setMed] = useState<string>('');
  const [blocked, setBlocked] = useState<string>('');
  const [rules, setRules] = useState<string>('');
  const { r } = useRules();
  const t = useToday();
  const questCount = useLiveQuery(() => db.quests.count(), []);
  const todoCount = useLiveQuery(() => db.todos.filter((x) => !x.archived).count(), []);
  const file = useRef<HTMLInputElement>(null);

  const importFile = async (files: FileList | null) => {
    const f = files?.[0];
    if (file.current) file.current.value = '';
    if (!f) return;
    try {
      const seed = JSON.parse(await f.text()) as Seed;
      if (!Array.isArray(seed.quests) && !Array.isArray(seed.itinerary)) throw new Error('No quests or itinerary in this file.');
      const r = await importSeed(seed);
      alert(`Imported: ${r.added} new, ${r.updated} updated. Your statuses and notes are unchanged.`);
    } catch (e) {
      alert(`Could not import this file: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  useEffect(() => {
    if (!r) return;
    void (async () => {
      const { apps } = await Guard.listApps({ icons: false });
      const name = (p: string) => apps.find((a) => a.pkg === p)?.label ?? p;
      const g = r.rules;
      const names = g.meditation.map(name);
      setMed(names.length ? names.join(', ') : 'None found yet');
      const blockedNames = g.blocked.map(name).sort((x, y) => x.localeCompare(y));
      setBlocked(blockedNames.length ? `${blockedNames.length}: ${blockedNames.join(', ')}` : 'None');
      setRules(
        g.profile === 'strict'
          ? 'Strict device: no window, no pass'
          : `${g.windowMinutes} min, start ${hhmm(g.eveningStartMin)}–${hhmm(g.windowLatestStartMin)} · sit after ${g.sitThresholdMin} min`,
      );
    })();
  }, [r]);

  const release = r?.pending.find((p) => p.kind === 'RELEASE');
  const waiting = r ? r.pending.filter((p) => p.kind !== 'RELEASE').length : 0;
  const protection = !r
    ? '…'
    : r.released
      ? 'Released'
      : release
        ? `Releasing in ${waitLeft(release.dueAt, Date.now())}`
        : `${r.protected ? 'On' : 'Starts once Accessibility is on'}${waiting ? ` · ${waiting} change${waiting > 1 ? 's' : ''} waiting` : ''}`;

  const restart = async () => {
    const ok = await ask({
      title: 'Restart the guard?',
      text: 'Setup runs again: Accessibility, device admin and your rules, with the 24-hour wait for anything looser. There is no trip end date until you set one.',
      action: 'Restart',
    });
    if (!ok) return;
    await Guard.restartGuard();
    nav.open('setup');
  };

  return (
    <Screen title="Settings" onBack={nav.back}>
      <SectionTitle>Guard</SectionTitle>
      {r?.ended ? (
        <>
          <RowButton onClick={() => void restart()}>
            <RotateCcw size={22} className="text-indigo" />
            <span className="flex-1">
              <span className="block text-[16px] font-semibold">Restart guard</span>
              <span className="block text-[14px] text-ink-soft">
                Ended{r.endedAt ? ` on ${new Date(r.endedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}` : ''}. Restarting goes through setup again.
              </span>
            </span>
            <ChevronRight size={20} className="text-ink-faint" />
          </RowButton>
          <RowButton onClick={() => nav.open('guardLog')}>
            <NotebookText size={22} className="text-indigo" />
            <span className="flex-1">
              <span className="block text-[16px] font-semibold">Guard log</span>
              <span className="block text-[14px] text-ink-soft">Sits, windows and passes</span>
            </span>
            <ChevronRight size={20} className="text-ink-faint" />
          </RowButton>
        </>
      ) : (
        <>
          <RowButton onClick={() => nav.open('setup')}>
            <ShieldCheck size={22} className="text-indigo" />
            <span className="flex-1 text-[16px] font-semibold">Guard setup</span>
            <ChevronRight size={20} className="text-ink-faint" />
          </RowButton>
          <RowButton onClick={() => nav.open('blockedApps')}>
            <Ban size={22} className="text-indigo" />
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] font-semibold">Blocked apps</span>
              <span className="block truncate text-[14px] text-ink-soft">{blocked || '…'}</span>
            </span>
            <ChevronRight size={20} className="text-ink-faint" />
          </RowButton>
          <RowButton onClick={() => nav.open('guardSettings')}>
            <SlidersHorizontal size={22} className="text-indigo" />
            <span className="flex-1">
              <span className="block text-[16px] font-semibold">Guard rules</span>
              <span className="block text-[14px] text-ink-soft">
                {rules || '…'}
                {r && r.lockUntil > 0 && ` · ${lockedText(r.lockUntil)}`}
              </span>
            </span>
            <ChevronRight size={20} className="text-ink-faint" />
          </RowButton>
          <RowButton onClick={() => nav.open('sites')}>
            <Globe size={22} className="text-indigo" />
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] font-semibold">Allowed sites</span>
              <span className="block truncate text-[14px] text-ink-soft">{r ? r.rules.domains.join(', ') || 'None' : '…'} · in their own screen</span>
            </span>
            <ChevronRight size={20} className="text-ink-faint" />
          </RowButton>
          <RowButton onClick={() => nav.open('protection')}>
            <LockKeyhole size={22} className="text-indigo" />
            <span className="flex-1">
              <span className="block text-[16px] font-semibold">Escape protection</span>
              <span className="block text-[14px] text-ink-soft">{protection}</span>
            </span>
            <ChevronRight size={20} className="text-ink-faint" />
          </RowButton>
          <RowButton onClick={() => nav.open('guardLog')}>
            <NotebookText size={22} className="text-indigo" />
            <span className="flex-1">
              <span className="block text-[16px] font-semibold">Guard log</span>
              <span className="block text-[14px] text-ink-soft">Sits, windows and passes</span>
            </span>
            <ChevronRight size={20} className="text-ink-faint" />
          </RowButton>
          <RowButton onClick={() => nav.open('meditationApps')}>
            <Flower2 size={22} className="text-indigo" />
            <span className="flex-1">
              <span className="block text-[16px] font-semibold">Meditation apps</span>
              <span className="block text-[14px] text-ink-soft">{med || '…'}</span>
            </span>
            <ChevronRight size={20} className="text-ink-faint" />
          </RowButton>
        </>
      )}
      <SectionTitle>To-dos</SectionTitle>
      <RowButton onClick={() => nav.open('todos')}>
        <ListChecks size={22} className="text-indigo" />
        <span className="flex-1">
          <span className="block text-[16px] font-semibold">To-dos</span>
          <span className="block text-[14px] text-ink-soft">{todoCount === undefined ? '…' : `${todoCount} to-do${todoCount === 1 ? '' : 's'}, each with its own rhythm`}</span>
        </span>
        <ChevronRight size={20} className="text-ink-faint" />
      </RowButton>
      <SectionTitle>Reminders</SectionTitle>
      <ReminderRow />
      <p className="px-1 text-[13px] text-ink-faint">A to-do’s own reminder is set on the to-do.</p>
      <SectionTitle>Data</SectionTitle>
      <RowButton onClick={() => nav.open('city')}>
        <MapPinned size={22} className="text-indigo" />
        <span className="flex-1">
          <span className="block text-[16px] font-semibold">Current city</span>
          <span className="block text-[14px] text-ink-soft">
            {t ? (t.today.overridden ? `${cityName(t.today.city)} (picked by you)` : `${t.today.label} (itinerary)`) : '…'}
          </span>
        </span>
        <ChevronRight size={20} className="text-ink-faint" />
      </RowButton>
      <RowButton onClick={() => file.current?.click()}>
        <FileUp size={22} className="text-indigo" />
        <span className="flex-1">
          <span className="block text-[16px] font-semibold">Import a quests file</span>
          <span className="block text-[14px] text-ink-soft">
            {questCount ?? '…'} quests. Merges by id; keeps your statuses and notes.
          </span>
        </span>
      </RowButton>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => void importFile(e.target.files)} />
      <RowButton onClick={() => nav.open('data')}>
        <HardDriveDownload size={22} className="text-indigo" />
        <span className="flex-1">
          <span className="block text-[16px] font-semibold">Export and import</span>
          <span className="block text-[14px] text-ink-soft">All your data as a file, with or without photos</span>
        </span>
        <ChevronRight size={20} className="text-ink-faint" />
      </RowButton>
      <SectionTitle>About</SectionTitle>
      <RowButton onClick={() => nav.open('diagnostics')}>
        <Activity size={22} className="text-indigo" />
        <span className="flex-1">
          <span className="block text-[16px] font-semibold">Diagnostics</span>
          <span className="block text-[14px] text-ink-soft">Raw signals from the meditation apps today</span>
        </span>
        <ChevronRight size={20} className="text-ink-faint" />
      </RowButton>
      <UpdateCard />
      {status && (
        <p className="px-1 pt-2 text-[13px] text-ink-faint">
          Japan Quest {status.version} · {status.device} · SDK {status.sdk}
        </p>
      )}
    </Screen>
  );
}
