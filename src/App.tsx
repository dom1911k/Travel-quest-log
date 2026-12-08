import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Compass, Gift, Images, Sun } from 'lucide-react';
import { TodayScreen } from './screens/TodayScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { SetupScreen } from './screens/SetupScreen';
import { DiagnosticsScreen } from './screens/DiagnosticsScreen';

import { AlbumScreen } from './screens/AlbumScreen';
import { CollectionScreen, CollectionsScreen } from './screens/CollectionScreen';
import { TodosScreen } from './screens/TodosScreen';
import { ShortlistScreen } from './screens/ShortlistScreen';
import { Toasts } from './components/Toast';
import { PhotoViewerHost } from './components/PhotoViewer';
import { ReviewScreen } from './screens/ReviewScreen';
import { OmiyageScreen } from './screens/OmiyageScreen';
import { DataScreen } from './screens/DataScreen';
import { ProtectionScreen } from './screens/ProtectionScreen';
import { AllowedSitesScreen } from './screens/AllowedSitesScreen';
import { SitScreen } from './screens/SitScreen';
import { BlockedAppsScreen, MeditationAppsScreen } from './screens/BlockedAppsScreen';
import { GuardSettingsScreen } from './screens/GuardSettingsScreen';
import { GuardLogScreen } from './screens/GuardLogScreen';
import { GuardHealthScreen } from './screens/GuardHealthScreen';
import { Guard, type NativePage } from './lib/guard';
import { scrollToWhenReady, useReminderMirror } from './lib/reminder';
import { useEveningPalette } from './lib/evening';
import { QuestsScreen } from './screens/QuestsScreen';
import { QuestScreen } from './screens/QuestScreen';
import { GiveMeADayScreen } from './screens/GiveMeADayScreen';
import { CityScreen } from './screens/CityScreen';
import { closeTopSheet } from './components/Sheet';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ConfirmHost } from './components/Confirm';
import { runStartup } from './lib/startup';
import { seedTripEnd } from './lib/tripEnd';
import { useTrip } from './lib/useToday';

export type Tab = 'today' | 'quests' | 'album' | 'omiyage';
export type Page =
  | 'settings'
  | 'setup'
  | 'diagnostics'
  | 'meditationApps'
  | 'sit'
  | 'blockedApps'
  | 'guardSettings'
  | 'guardLog'
  | 'guardHealth'
  | 'giveMeADay'
  | 'quest'
  | 'city'
  | 'review'
  | 'data'
  | 'protection'
  | 'sites'
  | 'collection'
  | 'collections'
  | 'todos'
  | 'shortlist';

type Params = Record<string, string>;
interface Entry {
  page: Page;
  params: Params;
}

export interface Nav {
  open: (p: Page, params?: Params) => void;
  back: () => void;
  tab: (t: Tab) => void;
}

const TABS: { id: Tab; label: string; Icon: typeof Sun }[] = [
  { id: 'today', label: 'Today', Icon: Sun },
  { id: 'quests', label: 'Quests', Icon: Compass },
  { id: 'album', label: 'Album', Icon: Images },
  { id: 'omiyage', label: 'Omiyage', Icon: Gift },
];

// Where each screen was scrolled to, so coming back from a detail page lands in the same spot.
const scrolls = new Map<string, number>();
const viewKeyOf = (tab: Tab, stack: Entry[]) => {
  const top = stack[stack.length - 1];
  return `${tab}/${stack.length}/${top?.page ?? ''}/${top?.params.id ?? ''}`;
};

/** Scrolls back to `y` once the screen has loaded enough to be that tall. */
function restoreScroll(y: number) {
  const start = Date.now();
  const step = () => {
    window.scrollTo(0, y);
    if (Math.abs(window.scrollY - y) > 2 && Date.now() - start < 1500) requestAnimationFrame(step);
  };
  step();
}

export function App() {
  const [tab, setTab] = useState<Tab>('today');
  const [stack, setStack] = useState<Entry[]>([]);
  // Bumped by "Back to Today" on a crashed screen, so even a crashed Today starts fresh.
  const [fresh, setFresh] = useState(0);
  useEffect(() => runStartup(), []);
  const { trip } = useTrip();
  useEffect(() => {
    if (trip) void seedTripEnd(trip).catch((e) => console.error('Trip end not set', e));
  }, [trip]);
  useReminderMirror();
  useEveningPalette();
  const top = stack[stack.length - 1];
  const page = top?.page;
  const params = top?.params ?? {};

  const viewKey = viewKeyOf(tab, stack);
  const currentView = useRef(viewKey);
  currentView.current = viewKey;
  const restoring = useRef(false);
  const goBack = () => {
    restoring.current = true;
    setStack((s) => s.slice(0, -1));
  };

  const nav: Nav = {
    open: (p, ps = {}) => {
      scrolls.set(currentView.current, window.scrollY);
      setStack((s) => [...s, { page: p, params: ps }]);
    },
    back: goBack,
    tab: (t) => {
      setStack([]);
      setTab(t);
    },
  };

  // Forward: start at the top. Back: where you were.
  useLayoutEffect(() => {
    if (restoring.current) {
      restoring.current = false;
      restoreScroll(scrolls.get(viewKey) ?? 0);
    } else window.scrollTo(0, 0);
  }, [viewKey]);

  // Android back: close the open page, then go to Today, then leave the app.
  const backState = useRef({ depth: 0, tab });
  const goBackRef = useRef(goBack);
  goBackRef.current = goBack;
  backState.current = { depth: stack.length, tab };
  useEffect(() => {
    const sub = CapApp.addListener('backButton', () => {
      const { depth, tab: t } = backState.current;
      if (closeTopSheet()) return;
      if (depth > 0) goBackRef.current();
      else if (t !== 'today') setTab('today');
      else void CapApp.minimizeApp();
    });
    return () => {
      void sub.then((s) => s.remove());
    };
  }, []);

  // The block screen and the timer notification open the app on a page.
  useEffect(() => {
    const go = (p: NativePage | null | undefined) => {
      if (p === 'today') {
        setStack([]);
        setTab('today');
      } else if (p === 'evening') {
        setStack([]);
        setTab('today');
        setTimeout(() => scrollToWhenReady('evening'), 100);
      } else if (p === 'sit') {
        setTab('today');
        setStack([{ page: 'sit', params: {} }]);
      } else if (p === 'guardSettings') {
        setTab('today');
        setStack([
          { page: 'settings', params: {} },
          { page: 'guardSettings', params: {} },
        ]);
      }
    };
    void Guard.takeLaunchPage().then((r) => go(r.page));
    const sub = Guard.addListener('navigate', (e) => go(e.page));
    return () => {
      void sub.then((s) => s.remove());
    };
  }, []);

  let content;
  if (page === 'settings') content = <SettingsScreen nav={nav} />;
  else if (page === 'setup') content = <SetupScreen nav={nav} />;
  else if (page === 'diagnostics') content = <DiagnosticsScreen nav={nav} />;
  else if (page === 'meditationApps') content = <MeditationAppsScreen nav={nav} />;
  else if (page === 'sit') content = <SitScreen nav={nav} />;
  else if (page === 'blockedApps') content = <BlockedAppsScreen nav={nav} />;
  else if (page === 'guardSettings') content = <GuardSettingsScreen nav={nav} />;
  else if (page === 'guardLog') content = <GuardLogScreen nav={nav} />;
  else if (page === 'guardHealth') content = <GuardHealthScreen nav={nav} />;
  else if (page === 'giveMeADay') content = <GiveMeADayScreen nav={nav} forTomorrow={params.for === 'tomorrow'} />;
  else if (page === 'quest') content = <QuestScreen nav={nav} id={params.id} />;
  else if (page === 'city') content = <CityScreen nav={nav} />;
  else if (page === 'review') content = <ReviewScreen nav={nav} />;
  else if (page === 'data') content = <DataScreen nav={nav} />;
  else if (page === 'protection') content = <ProtectionScreen nav={nav} />;
  else if (page === 'sites') content = <AllowedSitesScreen nav={nav} />;
  else if (page === 'collection') content = <CollectionScreen nav={nav} id={params.id} />;
  else if (page === 'collections') content = <CollectionsScreen nav={nav} />;
  else if (page === 'todos') content = <TodosScreen nav={nav} />;
  else if (page === 'shortlist') content = <ShortlistScreen nav={nav} stayKey={params.stay} />;
  else if (tab === 'today') content = <TodayScreen nav={nav} />;
  else if (tab === 'quests') content = <QuestsScreen nav={nav} />;
  else if (tab === 'album') content = <AlbumScreen nav={nav} />;
  else content = <OmiyageScreen nav={nav} />;

  return (
    <div className="min-h-full">
      <main key={`${tab}/${stack.length}/${page ?? ''}/${params.id ?? ''}/${fresh}`}>
        <ErrorBoundary
          screen={page ?? tab}
          onHome={() => {
            setStack([]);
            setTab('today');
            setFresh((n) => n + 1);
          }}
        >
          {content}
        </ErrorBoundary>
      </main>
      <Toasts />
      <ConfirmHost />
      <ErrorBoundary key={`viewer/${fresh}`} screen="viewer" onHome={() => setFresh((n) => n + 1)}>
        <PhotoViewerHost />
      </ErrorBoundary>
      <nav className="pb-safe fixed inset-x-0 bottom-0 border-t border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-xl">
          {TABS.map(({ id, label, Icon }) => {
            const active = tab === id && !page;
            return (
              <button
                key={id}
                onClick={() => nav.tab(id)}
                className={`flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[12px] font-semibold ${
                  active ? 'text-indigo' : 'text-ink-faint'
                }`}
              >
                <Icon size={22} strokeWidth={active ? 2.2 : 1.8} />
                <span className="max-w-full truncate px-0.5">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
