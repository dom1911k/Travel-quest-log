import { ShieldCheck } from 'lucide-react';
import type { Nav } from '../App';
import { Button, Card, Screen } from '../components/ui';
import { UpdateNotice } from '../components/Updates';
import { GuardCard } from '../components/GuardCard';
import { permissions, requiredDone, useGuardStatus } from '../lib/useGuardStatus';

const DATE = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

export function TodayScreen({ nav }: { nav: Nav }) {
  const { status } = useGuardStatus();
  const perms = status ? permissions(status).filter((p) => !p.optional) : [];
  const done = perms.filter((p) => p.ok && !p.warn).length;

  return (
    <Screen title="Today" subtitle={DATE.format(new Date())}>
      <UpdateNotice />
      {status && !requiredDone(status) && (
        <Card>
          <div className="flex items-start gap-3">
            <ShieldCheck size={24} className="text-ink-faint" />
            <div className="flex-1">
              <h3 className="text-[17px]">Guard setup</h3>
              <p className="mt-0.5 text-[15px] text-ink-soft">{`${done} of ${perms.length} switches on.`}</p>
            </div>
          </div>
          <Button className="mt-3 w-full" onClick={() => nav.open('setup')}>
            Set up the guard
          </Button>
        </Card>
      )}

      <GuardCard nav={nav} />

      <p className="px-1 text-[14px] leading-relaxed text-ink-faint">
        Milestone 1: the guard is live. The habit strip, quests and “Give me a day” come next.
      </p>
    </Screen>
  );
}
