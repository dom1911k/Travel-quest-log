import { useEffect, useState } from 'react';
import type { Nav } from '../App';
import { AppPicker } from '../components/AppPicker';
import { DelayedNotice, PendingList } from '../components/PendingList';
import { Button, Screen } from '../components/ui';
import { Guard, type PendingChange, type PendingKind } from '../lib/guard';
import { useRules } from '../lib/useRules';

/** Picks a set of apps that the 24-hour rule covers (blocked apps, meditation apps). */
function AppRulesScreen({ nav, field, kind, title, subtitle, delayNote }: {
  nav: Nav;
  field: 'blocked' | 'meditation';
  kind: PendingKind;
  title: string;
  subtitle: string;
  delayNote: string;
}) {
  const { r, setR } = useRules();
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [dirty, setDirty] = useState(false);
  const [delayed, setDelayed] = useState<PendingChange[]>();

  useEffect(() => {
    if (r && !dirty) setSelected(new Set(r.rules[field]));
  }, [r, dirty, field]);

  const toggle = (pkg: string) => {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(pkg)) n.delete(pkg);
      else n.add(pkg);
      return n;
    });
    setDirty(true);
  };

  const save = async () => {
    if (!selected) return;
    const res = await Guard.setRules({ [field]: [...selected] });
    setR(res);
    setDirty(false);
    if (res.delayed?.length) setDelayed(res.delayed);
    else nav.back();
  };

  return (
    <Screen title={title} subtitle={subtitle} onBack={nav.back}>
      <DelayedNotice delayed={delayed} />
      {r && <PendingList r={r} setR={setR} kinds={[kind]} />}
      {r?.protected && <p className="px-1 text-[14px] text-ink-faint">{delayNote}</p>}
      {selected && <AppPicker selected={selected} onToggle={toggle} />}
      <div className="h-20" />
      <div className="fixed inset-x-0 mx-auto max-w-xl px-4 pb-3" style={{ bottom: 'calc(4rem + env(safe-area-inset-bottom))' }}>
        <Button className="w-full shadow-sm" disabled={!dirty} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </Screen>
  );
}

export function BlockedAppsScreen({ nav }: { nav: Nav }) {
  return (
    <AppRulesScreen
      nav={nav}
      field="blocked"
      kind="UNBLOCK"
      title="Blocked apps"
      subtitle="These rest outside your evening window. Any browser you install later is added on its own."
      delayNote="Adding an app blocks it right away. Unblocking one waits 24 hours."
    />
  );
}

export function MeditationAppsScreen({ nav }: { nav: Nav }) {
  return (
    <AppRulesScreen
      nav={nav}
      field="meditation"
      kind="ADD_MEDITATION"
      title="Meditation apps"
      subtitle="Time in these apps counts as today's sit. Insight Timer and AudioDharma are picked automatically if installed."
      delayNote="Removing an app works right away. Adding one waits 24 hours, so a sit stays a sit."
    />
  );
}
