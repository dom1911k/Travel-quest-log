import { useEffect, useState } from 'react';
import { Activity, ChevronRight, Flower2, ShieldCheck } from 'lucide-react';
import type { Nav } from '../App';
import { RowButton, Screen } from '../components/ui';
import { UpdateCard } from '../components/Updates';
import { Guard } from '../lib/guard';
import { useGuardStatus } from '../lib/useGuardStatus';

export function SettingsScreen({ nav }: { nav: Nav }) {
  const { status } = useGuardStatus();
  const [med, setMed] = useState<string>('');

  useEffect(() => {
    void (async () => {
      const [{ packages }, { apps }] = await Promise.all([Guard.getMeditationPackages(), Guard.listApps({ icons: false })]);
      const names = packages.map((p) => apps.find((a) => a.pkg === p)?.label ?? p);
      setMed(names.length ? names.join(', ') : 'None found yet');
    })();
  }, []);

  return (
    <Screen title="Settings">
      <RowButton onClick={() => nav.open('setup')}>
        <ShieldCheck size={22} className="text-indigo" />
        <span className="flex-1 text-[16px] font-semibold">Guard setup</span>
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
