import { Fragment, useState, type ReactNode } from 'react';
import { Check, Compass, Eye, MapPin, Plus, Settings, ShieldCheck } from 'lucide-react';
import type { Nav } from '../App';
import { Button, Card, Screen, Skeleton } from '../components/ui';
import { UpdateNotice } from '../components/Updates';
import { WindowCard } from '../components/GuardCard';
import { HabitStrip } from '../components/HabitStrip';
import { ThisEvening } from '../components/ThisEvening';
import { TripEndCard } from '../components/TripEndCard';
import { ArrivalCard } from '../components/ArrivalCard';
import { arrivalFor } from '../lib/shortlist';
import { useShortlists } from '../lib/useShortlist';
import { BackHome } from './BackHome';
import { QuestCard } from '../components/QuestCard';
import { DoneSheet } from '../components/DoneSheet';
import { QuickAddSheet } from '../components/QuickAddSheet';
import { CaptureButton, GalleryButton } from '../components/Moment';
import { permissions } from '../lib/useGuardStatus';
import { useHealth } from '../lib/useHealth';
import { calmLine } from '../lib/health';
import { useGuardState, useTick } from '../lib/useGuardState';
import { useDayRecord, useQuests, useToday, useTrip } from '../lib/useToday';
import { mapsHref } from '../lib/maps';
import { useDayPhotos } from '../lib/useAlbum';
import { useTodos } from '../lib/useTodos';
import { JOURNAL } from '../lib/todos';
import { todaySections, type TodaySection } from '../lib/todayOrder';
import { ago, cityName, eyeOutFor, isLongHike, isOnsen, lastDone, type Category, type Quest } from '../lib/trip';

const DATE = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

export function TodayScreen({ nav }: { nav: Nav }) {
  const { status, health, long } = useHealth();
  const { state, setState, refresh } = useGuardState();
  const t = useToday();
  const quests = useQuests();
  const rec = useDayRecord(t?.today.day ?? '');
  const tomorrowRec = useDayRecord(t?.tomorrow.day ?? '');
  const dayPhotos = useDayPhotos(t?.today.day ?? '');
  const todos = useTodos(t?.today.day);
  const { trip } = useTrip();
  const lists = useShortlists();
  const now = useTick(!!state && (state.window.state === 'ACTIVE' || state.timer.running));
  const [doneQuest, setDoneQuest] = useState<Quest>();
  const [logPreset, setLogPreset] = useState<{ title: string; category: Category; duration?: string }>();

  const perms = status ? permissions(status).filter((p) => !p.optional) : [];
  const switchesOn = perms.filter((p) => p.ok && !p.warn).length;
  // The setup card is for a guard that isn't set up at all; later gaps are Guard health's (the
  // dot at once, a calm line after an hour). The card's own warning already covers Accessibility off.
  const notSetUp = perms.length > 0 && switchesOn === 0;
  const healthLine = calmLine(state && !state.guardOn ? long.filter((r) => r.key !== 'accessibility') : long);

  if (!t) return <Screen title="Today"><Skeleton blocks={['h-32', 'h-24', 'h-20']} /></Screen>;
  const { today, tomorrow } = t;
  if (state?.ended) return <BackHome nav={nav} info={today} rec={rec} rows={todos?.rows ?? []} guard={state} />;
  const thing = quests?.find((q) => q.id === rec?.questId);
  const tomorrowThing = quests?.find((q) => q.id === tomorrowRec?.questId);
  const hour = new Date(now).getHours();
  const order = todaySections(hour);
  const evening = order[0] === 'thisEvening';
  const arrival = trip ? arrivalFor(trip, today.day, hour) : undefined;
  const journal = todos?.rows.find((r) => r.todo.id === JOURNAL && r.state.onStrip);

  // One open photo quest for here, the same all day: a quiet line, not a task.
  const eye = quests ? eyeOutFor(quests, { day: today.day, cities: today.cities, carDay: today.carDay }, new Set(rec?.questId ? [rec.questId] : [])) : undefined;

  const lastOnsen = quests && lastDone(quests, isOnsen);
  const lastHike = quests && lastDone(quests, isLongHike);

  const sections: Record<TodaySection, ReactNode> = {
    thisEvening: (
      <div id="evening" className="scroll-mt-4">
        <ThisEvening today={today} tomorrow={tomorrow} rec={rec} tomorrowThing={tomorrowThing} photos={dayPhotos ?? []} journal={journal} nav={nav} />
      </div>
    ),
    thing: (
      <>
      {thing ? (
        <Card>
          <p className="mb-2 text-[12px] font-bold tracking-wider text-ink-faint">TODAY'S ONE THING</p>
          <QuestCard q={thing} why onClick={() => nav.open('quest', { id: thing.id })} />
          {thing.status === 'done' ? (
            <p className="mt-3 flex items-center gap-2 text-[15px] text-matcha">
              <Check size={18} strokeWidth={2.6} /> Done{thing.note ? `: “${thing.note}”` : ''}
            </p>
          ) : (
            <div className="mt-3 flex gap-2">
              <Button className="flex-1" onClick={() => setDoneQuest(thing)}>
                <Check size={18} /> Done
              </Button>
              <a href={mapsHref(thing)} className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-indigo/40 px-4 text-[15px] font-semibold text-indigo active:bg-indigo-soft">
                <MapPin size={18} /> Maps
              </a>
            </div>
          )}
          <Button kind="quiet" className="-ml-4 mt-1" onClick={() => nav.open('giveMeADay')}>
            Something else
          </Button>
        </Card>
      ) : (
        <button onClick={() => nav.open('giveMeADay')} className="block w-full rounded-2xl bg-indigo p-5 text-left text-paper active:bg-indigo/90">
          <span className="flex items-center gap-3">
            <Compass size={28} />
            <span className="font-display text-[24px]">Give me a day</span>
          </span>
          <span className="mt-1 block text-[15px] text-paper/80">Three quick questions, then one idea for {today.cities.map(cityName).join(' or ')}.</span>
        </button>
      )}
      {eye && (
        <button onClick={() => nav.open('quest', { id: eye.id })} className="-mt-1 flex min-h-11 w-full items-start gap-2.5 px-1 text-left text-[15px] leading-snug text-ink-soft active:opacity-70">
          <Eye size={17} className="mt-0.5 shrink-0 text-ink-faint" />
          <span>
            Keep an eye out for: <i className="font-display text-ink">{eye.title}</i>
          </span>
        </button>
      )}
      </>
    ),
    habits: (
      <>
            <HabitStrip info={today} rec={rec} guard={state} now={now} nav={nav} rows={todos?.rows ?? []} hide={evening && journal ? [JOURNAL] : []} />
      </>
    ),
    window: (
      <>
      <WindowCard state={state} setState={setState} refresh={refresh} now={now} nav={nav} health={healthLine} />
      </>
    ),
    tomorrow: (
      <>
      {tomorrowThing && (
        <Card>
          <p className="mb-2 text-[12px] font-bold tracking-wider text-ink-faint">TOMORROW</p>
          {tomorrow.city !== today.city && <p className="mb-2 text-[15px] text-ink-soft">Tomorrow you're in {cityName(tomorrow.city)}.</p>}
          {tomorrowThing ? (
            <>
              <QuestCard q={tomorrowThing} onClick={() => nav.open('quest', { id: tomorrowThing.id })} />
              <Button kind="quiet" className="-ml-4 mt-1" onClick={() => nav.open('giveMeADay', { for: 'tomorrow' })}>
                Change
              </Button>
            </>
          ) : (
            <Button kind="outline" className="w-full" onClick={() => nav.open('giveMeADay', { for: 'tomorrow' })}>
              Pick tomorrow’s one thing
            </Button>
          )}
        </Card>
      )}
      </>
    ),
    facts: (
      <>
      {quests && (
        <div className="space-y-1 px-1 text-[15px] text-ink-soft">
          <Fact label="Last onsen/sento" day={lastOnsen} today={today.day} onLog={() => setLogPreset({ title: 'Sento', category: 'onsen' })} />
          <Fact label="Last 3h+ hike" day={lastHike} today={today.day} onLog={() => setLogPreset({ title: 'Hike', category: 'nature', duration: '3h+' })} />
        </div>
      )}
      </>
    ),
  };

  const subtitle = (
    <>
      {DATE.format(new Date())}
      {today.workday ? ' · workday' : ''}
      {today.carDay ? ' · car day' : ''}
      {today.dayTrip && <span className="block text-[14px] text-ink-faint">Day trip option: {today.dayTrip.label}</span>}
    </>
  );

  return (
    <Screen title={today.overridden ? today.label : cityName(today.city)} subtitle={subtitle} right={
        <div className="mt-1 flex items-center gap-1">
          {health && (
            <button
              onClick={() => nav.open('guardHealth')}
              aria-label={health.amber ? 'Guard health: something needs a look' : 'Guard health: all set'}
              className="flex h-12 w-9 items-center justify-center rounded-full active:bg-line/60"
            >
              <span className={`rounded-full ${health.amber ? 'h-3 w-3 bg-kin ring-4 ring-kin/20' : 'h-2 w-2 bg-ink-faint/35'}`} />
            </button>
          )}
          <GalleryButton />
          <CaptureButton />
          <button onClick={() => nav.open('settings')} aria-label="Settings" className="flex h-12 w-12 items-center justify-center rounded-full text-ink-soft active:bg-line/60">
            <Settings size={23} />
          </button>
        </div>
      }
    >
      <UpdateNotice />
      {notSetUp && (
        <Card>
          <div className="flex items-start gap-3">
            <ShieldCheck size={24} className="text-ink-faint" />
            <div className="flex-1">
              <h3 className="text-[17px]">Guard setup</h3>
              <p className="mt-0.5 text-[15px] text-ink-soft">{`${switchesOn} of ${perms.length} switches on.`}</p>
            </div>
          </div>
          <Button className="mt-3 w-full" onClick={() => nav.open('setup')}>
            Set up the guard
          </Button>
        </Card>
      )}

      {state?.endEligible && <TripEndCard onEnded={() => void refresh()} />}
      {arrival && lists && !lists[arrival.key] && <ArrivalCard stay={arrival} nav={nav} />}

      {order.map((k) => (
        <Fragment key={k}>{sections[k]}</Fragment>
      ))}

      {doneQuest && <DoneSheet quest={doneQuest} onClose={() => setDoneQuest(undefined)} />}
      {logPreset && (
        <QuickAddSheet
          city={today.city}
          cities={today.cities}
          preset={{ ...logPreset, done: true }}
          onClose={() => setLogPreset(undefined)}
        />
      )}
    </Screen>
  );
}

function Fact({ label, day, today, onLog }: { label: string; day?: string; today: string; onLog: () => void }) {
  return (
    <div className="flex min-h-10 items-center gap-2">
      <span className="flex-1">
        {label}: {day ? ago(day, today) : 'not yet this trip'}
      </span>
      <button onClick={onLog} aria-label={`Log: ${label}`} className="-mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-faint active:bg-line/60">
        <Plus size={18} />
      </button>
    </div>
  );
}
