import { useEffect, useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { Guard, type InstalledApp } from '../lib/guard';

/** Searchable multi-select list of installed apps. */
export function AppPicker({ selected, onToggle, hide, locked }: {
  selected: Set<string>;
  onToggle: (pkg: string) => void;
  hide?: (a: InstalledApp) => boolean;
  /** True when this app's toggle is locked (the rule lock forbids the change). */
  locked?: (pkg: string) => boolean;
}) {
  const [apps, setApps] = useState<InstalledApp[] | null>(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    void Guard.listApps().then((r) => setApps(r.apps));
  }, []);

  const shown = useMemo(() => {
    if (!apps) return [];
    const needle = q.trim().toLowerCase();
    const allowed = hide ? apps.filter((a) => !hide(a)) : apps;
    const list = needle ? allowed.filter((a) => a.label.toLowerCase().includes(needle) || a.pkg.includes(needle)) : allowed;
    // Selected apps first, so the current choice is visible without scrolling.
    return [...list].sort((a, b) => Number(selected.has(b.pkg)) - Number(selected.has(a.pkg)));
  }, [apps, q, selected, hide]);

  return (
    <div>
      <label className="flex min-h-12 items-center gap-2 rounded-xl border border-line bg-paper px-3">
        <Search size={18} className="text-ink-faint" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search apps"
          className="min-w-0 flex-1 bg-transparent py-3 text-[16px] outline-none placeholder:text-ink-faint"
        />
      </label>
      {!apps && <p className="p-4 text-ink-soft">Loading installed apps…</p>}
      <ul className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-paper">
        {shown.map((a) => {
          const on = selected.has(a.pkg);
          const off = locked?.(a.pkg) ?? false;
          return (
            <li key={a.pkg}>
              <button
                onClick={() => onToggle(a.pkg)}
                disabled={off}
                className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left active:bg-line/40 disabled:opacity-50"
              >
                {a.icon ? <img src={a.icon} alt="" className="h-9 w-9 rounded-lg" /> : <div className="h-9 w-9 rounded-lg bg-line" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px]">{a.label}</span>
                  <span className="block truncate text-[12px] text-ink-faint">{a.pkg}</span>
                </span>
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full border ${
                    on ? 'border-indigo bg-indigo text-paper' : 'border-line'
                  }`}
                >
                  {on && <Check size={16} strokeWidth={3} />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
