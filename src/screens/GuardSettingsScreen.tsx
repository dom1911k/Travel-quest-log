import { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { Nav } from '../App';
import { Button, Card, Screen } from '../components/ui';
import { Guard, type GuardSettings } from '../lib/guard';
import { hhmm, parseHhmm } from '../lib/format';

const THRESHOLDS = [10, 15, 20, 30];

export function GuardSettingsScreen({ nav }: { nav: Nav }) {
  const [s, setS] = useState<GuardSettings | null>(null);
  const [start, setStart] = useState('18:00');
  const [item, setItem] = useState('');
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    void Guard.getGuardSettings().then((r) => {
      setS(r);
      setStart(hhmm(r.eveningStartMin));
    });
  }, []);

  if (!s) return <Screen title="Guard rules" onBack={nav.back}>{null}</Screen>;

  const change = (patch: Partial<GuardSettings>) => {
    setS({ ...s, ...patch });
    setDirty(true);
  };

  const addItem = () => {
    const v = item.trim();
    if (!v) return;
    change({ instead: [...s.instead, v] });
    setItem('');
  };

  const startMin = parseHhmm(start);

  const save = async () => {
    if (startMin === null) return;
    await Guard.setGuardSettings({ eveningStartMin: startMin, sitThresholdMin: s.sitThresholdMin, instead: s.instead });
    nav.back();
  };

  return (
    <Screen title="Guard rules" onBack={nav.back}>
      <Card>
        <h3 className="text-[17px]">Evening window opens at</h3>
        <p className="mt-0.5 text-[15px] text-ink-soft">
          From then on, once today's sit is done, you can start your {s.windowMinutes} minutes.
        </p>
        <input
          type="time"
          value={start}
          onChange={(e) => {
            setStart(e.target.value);
            setDirty(true);
          }}
          className="mt-3 min-h-12 rounded-xl border border-line bg-white px-3 text-[18px] tabular-nums outline-none focus:border-indigo/50"
        />
      </Card>

      <Card>
        <h3 className="text-[17px]">A sit counts after</h3>
        <p className="mt-0.5 text-[15px] text-ink-soft">Minutes in your meditation app today, added up.</p>
        <div className="mt-3 flex gap-2">
          {THRESHOLDS.map((m) => (
            <button
              key={m}
              onClick={() => change({ sitThresholdMin: m })}
              className={`min-h-12 flex-1 rounded-xl border text-[15px] font-semibold ${
                s.sitThresholdMin === m ? 'border-indigo bg-indigo-soft text-indigo' : 'border-line text-ink-soft'
              }`}
            >
              {m} min
            </button>
          ))}
        </div>
      </Card>

      <Card>
        <h3 className="text-[17px]">“Instead, maybe”</h3>
        <p className="mt-0.5 text-[15px] text-ink-soft">Shown on the block screen. Tapping one takes you to the home screen.</p>
        <ul className="mt-3 divide-y divide-line">
          {s.instead.map((v, i) => (
            <li key={`${v}-${i}`} className="flex min-h-12 items-center gap-2">
              <span className="flex-1 text-[16px]">{v}</span>
              <button
                aria-label={`Remove ${v}`}
                onClick={() => change({ instead: s.instead.filter((_, j) => j !== i) })}
                className="flex h-10 w-10 items-center justify-center rounded-full text-ink-faint active:bg-line/60"
              >
                <X size={18} />
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <input
            value={item}
            onChange={(e) => setItem(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addItem()}
            placeholder="Add something"
            className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-white px-3 text-[16px] outline-none placeholder:text-ink-faint focus:border-indigo/50"
          />
          <Button kind="outline" onClick={addItem} disabled={!item.trim()}>
            <Plus size={18} />
          </Button>
        </div>
      </Card>

      <div className="h-20" />
      <div className="fixed inset-x-0 mx-auto max-w-xl px-4 pb-3" style={{ bottom: 'calc(4rem + env(safe-area-inset-bottom))' }}>
        <Button className="w-full shadow-sm" disabled={!dirty || startMin === null} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </Screen>
  );
}
