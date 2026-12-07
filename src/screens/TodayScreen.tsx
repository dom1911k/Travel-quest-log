import { Activity, ShieldCheck } from 'lucide-react';
import type { Nav } from '../App';
import { Button, Card, Screen } from '../components/ui';
import { UpdateNotice } from '../components/Updates';
import { permissions, requiredDone, useGuardStatus } from '../lib/useGuardStatus';

const DATE = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

export function TodayScreen({ nav }: { nav: Nav }) {
  const { status } = useGuardStatus();
  const perms = status ? permissions(status).filter((p) => !p.optional) : [];
  const done = perms.filter((p) => p.ok && !p.warn).length;

  return (
    <Screen title="Today" subtitle={DATE.format(new Date())}>
      <UpdateNotice />
      <Card>
        <div className="flex items-start gap-3">
          <ShieldCheck size={24} className={status && requiredDone(status) ? 'text-matcha' : 'text-ink-faint'} />
          <div className="flex-1">
            <h3 className="text-[17px]">Guard setup</h3>
            <p className="mt-0.5 text-[15px] text-ink-soft">
              {status ? `${done} of ${perms.length} switches on.` : 'Checking…'}
              {status && requiredDone(status) ? ' Ready to measure.' : ''}
            </p>
          </div>
        </div>
        {status && !requiredDone(status) && (
          <Button className="mt-3 w-full" onClick={() => nav.open('setup')}>
            Set up the guard
          </Button>
        )}
      </Card>

      <Card>
        <div className="flex items-start gap-3">
          <Activity size={24} className="text-indigo" />
          <div className="flex-1">
            <h3 className="text-[17px]">Measure a real sit</h3>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[15px] leading-snug text-ink-soft">
              <li>Turn on the switches above.</li>
              <li>Sit with Insight Timer the way you normally do, screen locked.</li>
              <li>Later, play an AudioDharma talk or guided sit.</li>
              <li>Open the diagnostic screen, check which signals counted the time, and tap “Share report”.</li>
            </ol>
          </div>
        </div>
        <Button kind="outline" className="mt-3 w-full" onClick={() => nav.open('diagnostics')}>
          Open diagnostics
        </Button>
      </Card>

      <p className="px-1 text-[14px] leading-relaxed text-ink-faint">
        Milestone 0: this build only measures. Nothing is blocked yet. The habit strip, quests and “Give me a day” come next.
      </p>
    </Screen>
  );
}
