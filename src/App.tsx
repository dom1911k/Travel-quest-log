import { useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { BookOpen, Compass, Gift, Settings as SettingsIcon, Sun } from 'lucide-react';
import { TodayScreen } from './screens/TodayScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { SetupScreen } from './screens/SetupScreen';
import { DiagnosticsScreen } from './screens/DiagnosticsScreen';
import { MeditationAppsScreen } from './screens/MeditationAppsScreen';
import { LaterScreen } from './screens/LaterScreen';

export type Tab = 'today' | 'quests' | 'log' | 'omiyage' | 'settings';
export type Page = 'setup' | 'diagnostics' | 'meditationApps';

export interface Nav {
  open: (p: Page) => void;
  back: () => void;
  tab: (t: Tab) => void;
}

const TABS: { id: Tab; label: string; Icon: typeof Sun }[] = [
  { id: 'today', label: 'Today', Icon: Sun },
  { id: 'quests', label: 'Quests', Icon: Compass },
  { id: 'log', label: 'Log', Icon: BookOpen },
  { id: 'omiyage', label: 'Omiyage', Icon: Gift },
  { id: 'settings', label: 'Settings', Icon: SettingsIcon },
];

export function App() {
  const [tab, setTab] = useState<Tab>('today');
  const [stack, setStack] = useState<Page[]>([]);
  const page = stack[stack.length - 1];

  const nav: Nav = {
    open: (p) => setStack((s) => [...s, p]),
    back: () => setStack((s) => s.slice(0, -1)),
    tab: (t) => {
      setStack([]);
      setTab(t);
    },
  };

  // Android back: close the open page, then go to Today, then leave the app.
  const backState = useRef({ depth: 0, tab });
  backState.current = { depth: stack.length, tab };
  useEffect(() => {
    const sub = CapApp.addListener('backButton', () => {
      const { depth, tab: t } = backState.current;
      if (depth > 0) setStack((s) => s.slice(0, -1));
      else if (t !== 'today') setTab('today');
      else void CapApp.minimizeApp();
    });
    return () => {
      void sub.then((s) => s.remove());
    };
  }, []);

  let content;
  if (page === 'setup') content = <SetupScreen nav={nav} />;
  else if (page === 'diagnostics') content = <DiagnosticsScreen nav={nav} />;
  else if (page === 'meditationApps') content = <MeditationAppsScreen nav={nav} />;
  else if (tab === 'today') content = <TodayScreen nav={nav} />;
  else if (tab === 'settings') content = <SettingsScreen nav={nav} />;
  else content = <LaterScreen tab={tab} />;

  return (
    <div className="min-h-full">
      <main key={`${tab}/${page ?? ''}`}>{content}</main>
      <nav className="pb-safe fixed inset-x-0 bottom-0 border-t border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-xl">
          {TABS.map(({ id, label, Icon }) => {
            const active = tab === id && !page;
            return (
              <button
                key={id}
                onClick={() => nav.tab(id)}
                className={`flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-[12px] font-semibold ${
                  active ? 'text-indigo' : 'text-ink-faint'
                }`}
              >
                <Icon size={22} strokeWidth={active ? 2.2 : 1.8} />
                {label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
