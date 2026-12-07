import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, Ban, ChevronRight, FileUp, Flower2, MapPinned, NotebookText, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import type { Nav } from '../App';
import { RowButton, Screen } from '../components/ui';
import { UpdateCard } from '../components/Updates';
import { Guard } from '../lib/guard';
import { useGuardStatus } from '../lib/useGuardStatus';
import { hhmm } from '../lib/format';
import { db, importSeed } from '../lib/db';
import { cityName, type Seed } from '../lib/trip';
import { useToday } from '../lib/useToday';

export function SettingsScreen({ nav }: { nav: Nav }) {
  const { status } = useGuardStatus();
  const [med, setMed] = useState<string>('');
  const [blocked, setBlocked] = useState<string>('');
  const [rules, setRules] = useState<string>('');
  const t = useToday();
  const questCount = useLiveQuery(() => db.quests.count(), []);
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
    void (async () => {
      const [{ packages }, { apps }] = await Promise.all([Guard.getMeditationPackages(), Guard.listApps({ icons: false })]);
      const names = packages.map((p) => apps.find((a) => a.pkg === p)?.label ?? p);
      setMed(names.length ? names.join(', ') : 'None found yet');
      const [b, g] = await Promise.all([Guard.getBlocklist(), Guard.getGuardSettings()]);
      const blockedNames = b.packages.map((p) => apps.find((a) => a.pkg === p)?.label ?? p).sort((x, y) => x.localeCompare(y));
      setBlocked(blockedNames.length ? `${blockedNames.length}: ${blockedNames.join(', ')}` : 'None');
      setRules(`Window from ${hhmm(g.eveningStartMin)} · sit after ${g.sitThresholdMin} min`);
    })();
  }, []);

  return (
    <Screen title="Settings">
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
          <span className="block text-[14px] text-ink-soft">{rules || '…'}</span>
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
