import { useState } from 'react';
import { Globe, Plus, X } from 'lucide-react';
import type { Nav } from '../App';
import { LockedLine } from '../components/Lock';
import { DelayedNotice, PendingList } from '../components/PendingList';
import { Button, Card, Screen, Skeleton } from '../components/ui';
import { Guard, type PendingChange } from '../lib/guard';
import { useRules } from '../lib/useRules';

/** "https://www.jpdb.io/review" → "jpdb.io"; null if it isn't a plain domain. */
export function cleanDomain(input: string): string | null {
  let s = input.trim().toLowerCase();
  s = s.replace(/^[a-z]+:\/\//, '').replace(/[/?#].*$/, '').replace(/^www\./, '');
  return /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(s) ? s : null;
}

export function AllowedSitesScreen({ nav }: { nav: Nav }) {
  const { r, setR } = useRules();
  const [input, setInput] = useState('');
  const [delayed, setDelayed] = useState<PendingChange[]>();
  const [error, setError] = useState<string | null>(null);
  if (!r) return <Screen title="Allowed sites" onBack={nav.back}><Skeleton /></Screen>;
  const domain = cleanDomain(input);
  const locked = r.lockUntil > 0;

  const save = async (domains: string[]) => {
    setError(null);
    try {
      const res = await Guard.setRules({ domains });
      setR(res);
      setDelayed(res.delayed?.length ? res.delayed : undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Screen
      title="Allowed sites"
      subtitle="The jpdb icon opens these in a Chrome tab, with your Chrome login (Google sign-in works). The guard lets that tab stay only on these sites and Google's sign-in page."
      onBack={nav.back}
    >
      <Button className="w-full" onClick={() => void Guard.openWebApp()}>
        <Globe size={18} /> Open jpdb
      </Button>
      <button onClick={() => void Guard.openWebApp({ builtin: true })} className="w-full text-center text-[14px] font-semibold text-indigo">
        Or open in the built-in screen (email login only)
      </button>
      <DelayedNotice delayed={delayed} />
      <PendingList r={r} setR={setR} kinds={['ADD_DOMAIN']} />
      <Card>
        <ul className="divide-y divide-line">
          {r.rules.domains.map((d) => (
            <li key={d} className="flex min-h-12 items-center gap-2">
              <span className="flex-1 text-[16px]">{d}</span>
              <button
                aria-label={`Remove ${d}`}
                onClick={() => void save(r.rules.domains.filter((x) => x !== d))}
                className="flex h-10 w-10 items-center justify-center rounded-full text-ink-faint active:bg-line/60"
              >
                <X size={18} />
              </button>
            </li>
          ))}
          {!r.rules.domains.length && <li className="py-2 text-[15px] text-ink-soft">None.</li>}
        </ul>
        <div className="mt-2 flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="example.com"
            disabled={locked}
            autoCapitalize="none"
            inputMode="url"
            className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-white px-3 text-[16px] outline-none placeholder:text-ink-faint focus:border-indigo/50"
          />
          <Button
            kind="outline"
            disabled={locked || !domain || r.rules.domains.includes(domain)}
            onClick={() => {
              if (!domain) return;
              setInput('');
              void save([...r.rules.domains, domain]);
            }}
          >
            <Plus size={18} />
          </Button>
        </div>
        {r.protected && !locked && <p className="mt-2 text-[14px] text-ink-faint">Removing a site is instant. Adding one waits 24 hours, so it can't become a back door.</p>}
        {locked && <LockedLine until={r.lockUntil} what="Adding a site" className="mt-2" />}
        {error && <p className="mt-2 text-[14px] text-beni">{error}</p>}
      </Card>
    </Screen>
  );
}
