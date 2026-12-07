import { useEffect, useState } from 'react';
import { Activity, Ban, ChevronRight, Flower2, NotebookText, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import type { Nav } from '../App';
import { RowButton, Screen } from '../components/ui';
import { UpdateCard } from '../components/Updates';
import { Guard } from '../lib/guard';
import { useGuardStatus } from '../lib/useGuardStatus';
import { hhmm } from '../lib/format';

export function SettingsScreen({ nav }: { nav: Nav }) {
  const { status } = useGuardStatus();
  const [med, setMed] = useState<string>('');
  const [blocked, setBlocked] = useState<string>('');
  const [rules, setRules] = useState<string>('');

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
