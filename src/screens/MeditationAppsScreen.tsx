import { useEffect, useState } from 'react';
import type { Nav } from '../App';
import { AppPicker } from '../components/AppPicker';
import { Button, Screen } from '../components/ui';
import { Guard } from '../lib/guard';

export function MeditationAppsScreen({ nav }: { nav: Nav }) {
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    void Guard.getMeditationPackages().then((r) => setSelected(new Set(r.packages)));
  }, []);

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
    await Guard.setMeditationPackages({ packages: [...selected] });
    nav.back();
  };

  return (
    <Screen
      title="Meditation apps"
      subtitle="Time in these apps counts as today's sit. Insight Timer and AudioDharma are picked automatically if installed."
      onBack={nav.back}
    >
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
